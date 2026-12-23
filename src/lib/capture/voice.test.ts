import assert from "node:assert/strict";
import { mock, test, type TestContext } from "node:test";
import { createDictation, mergeSegments, type Recognition, type VoiceSnapshot } from "./voice.ts";

test("parçalar sırayla birleşir", () => {
  assert.equal(mergeSegments(["yarın saat üçte", " komite  toplantısı "]), "yarın saat üçte komite toplantısı");
  assert.equal(mergeSegments(["", "  "]), "");
});

test("yinelenen ve birikimli sonuçlar bir kez sayılır", () => {
  assert.equal(mergeSegments(["süt al", "Süt al."]), "Süt al.");
  assert.equal(mergeSegments(["yarın", "yarın toplantı", "yarın toplantı var"]), "yarın toplantı var");
  assert.equal(mergeSegments(["süt al", "ekmek", "ekmek al"]), "süt al ekmek al");
  assert.equal(mergeSegments(["süt al", "ekmek al", "süt al ekmek al yumurta"]), "süt al ekmek al yumurta");
  assert.equal(mergeSegments(["İstanbul", "istanbul bileti"]), "istanbul bileti");
});

test("kelime sınırı olmayan benzerlik tekrar sayılmaz", () => {
  assert.equal(mergeSegments(["gel", "gelecek hafta"]), "gel gelecek hafta");
});

class Fake implements Recognition {
  static all: Fake[] = [];
  static throws = false;
  lang = "";
  interimResults = false;
  continuous = false;
  onresult: Recognition["onresult"] = null;
  onerror: Recognition["onerror"] = null;
  onend: Recognition["onend"] = null;
  stopped = false;
  start() {
    Fake.all.push(this);
    if (Fake.throws) throw new Error("x");
  }
  stop() {
    this.stopped = true;
  }
  abort() {}
  say(...items: [string, boolean?][]) {
    this.onresult?.({ results: items.map(([transcript, isFinal]) => ({ isFinal: Boolean(isFinal), 0: { transcript } })) });
  }
}

function setup(t: TestContext) {
  Fake.all = [];
  Fake.throws = false;
  mock.timers.enable({ apis: ["setTimeout", "Date"] });
  t.after(() => mock.timers.reset());
  let last: VoiceSnapshot = { status: "idle", final: "", interim: "", message: "" };
  const d = createDictation(() => Fake, { onChange: (s) => (last = s) });
  d.start();
  return { d, get: () => last, rec: () => Fake.all[Fake.all.length - 1] };
}

test("oturum kendiliğinden kapanınca yeniden açılır ve metin birikir", async (t) => {
  const { d, get, rec } = setup(t);
  assert.equal(rec().continuous, true);
  rec().say(["süt al", true]);
  mock.timers.tick(5000);
  rec().onend?.();
  mock.timers.tick(200);
  assert.equal(Fake.all.length, 2);
  rec().say(["ekmek"]); // yalnızca geçici sonuçla biten oturum da korunur
  assert.deepEqual([get().final, get().interim], ["süt al", "ekmek"]);
  mock.timers.tick(5000);
  rec().onerror?.({ error: "no-speech" });
  rec().onend?.();
  mock.timers.tick(200);
  assert.equal(get().status, "listening");
  const done = d.finish();
  assert.equal(rec().stopped, true);
  rec().say(["yumurta", true]);
  rec().onend?.();
  assert.equal(await done, "süt al ekmek yumurta");
  assert.equal(get().status, "idle");
});

test("son sonuç gelmezse bir saniye sonra eldekini verir", async (t) => {
  const { d, rec } = setup(t);
  rec().say(["merhaba"]);
  const done = d.finish();
  mock.timers.tick(1000);
  assert.equal(await done, "merhaba");
});

test("art arda hemen kapanan oturumlar geri çekilip durur", (t) => {
  const { get, rec } = setup(t);
  for (let i = 0; i < 20; i++) {
    rec().onend?.();
    // yeni oturum açılır açılmaz kapansın diye saat küçük adımlarla ilerler
    for (let ms = 0, n = Fake.all.length; ms < 5000 && Fake.all.length === n; ms += 50) mock.timers.tick(50);
  }
  assert.equal(Fake.all.length, 5);
  assert.equal(get().status, "stopped");
  assert.ok(get().message);
});

test("start() sürekli hata verirse durur", (t) => {
  Fake.all = [];
  Fake.throws = true;
  mock.timers.enable({ apis: ["setTimeout", "Date"] });
  t.after(() => mock.timers.reset());
  let status = "";
  createDictation(() => Fake, { onChange: (s) => (status = s.status) }).start();
  for (let i = 0; i < 20; i++) mock.timers.tick(10_000);
  assert.equal(Fake.all.length, 5);
  assert.equal(status, "stopped");
});

test("izin hatası durdurur; duraklatma metni korur ve devam edilebilir; vazgeç atar", async (t) => {
  const { d, get, rec } = setup(t);
  rec().say(["bir"]);
  d.pause();
  assert.deepEqual([get().status, get().final], ["stopped", "bir"]);
  d.start();
  rec().say(["iki"]);
  rec().onerror?.({ error: "not-allowed" });
  assert.equal(get().status, "stopped");
  assert.match(get().message, /Mikrofon izni yok/);
  assert.equal(await d.finish(), "bir iki");
  d.start();
  rec().say(["üç"]);
  d.cancel();
  assert.deepEqual([get().status, get().final, get().interim], ["idle", "", ""]);
});
