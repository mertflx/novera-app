"use client";

import { Copy, Pencil, Pin, Plus, Search, Trash2 } from "lucide-react";
import { useState } from "react";
import { LinksIcon } from "@/components/icons";
import { SiteIcon } from "@/components/site-icon";
import { Button, Card, EmptyState, Field, IconButton, Input, Modal, PageHeader, SwipeRow, Switch } from "@/components/ui";
import { deleteRow, insertRow, updateRow, useTable } from "@/lib/data";
import { toast } from "@/lib/toast";
import type { ProjectLink } from "@/lib/types";
import { displayUrl, normalizeUrl, shortHash } from "@/lib/url";

const lower = (s: string) => s.toLocaleLowerCase("tr-TR");

async function copy(url: string) {
  try {
    await navigator.clipboard.writeText(url);
    toast("Link kopyalandı", "success");
  } catch {
    toast("Link kopyalanamadı.", "error");
  }
}

export default function ProjectLinksPage() {
  const links = useTable("project_links");
  const [editing, setEditing] = useState<ProjectLink | "new" | null>(null);
  const [query, setQuery] = useState("");
  const searchable = links.rows.length > 6;
  const q = searchable ? lower(query.trim()) : "";
  // Sabitlenenler önce, sonra en yeni
  const list = links.rows
    .filter((l) => !q || lower(`${l.title} ${l.url} ${l.note}`).includes(q))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.created_at.localeCompare(a.created_at));

  return (
    <>
      <PageHeader
        title="Projelerim"
        subtitle="Proje linklerin tek yerde dursun, unutulmasın."
        action={
          <Button variant="primary" onClick={() => setEditing("new")}>
            <Plus className="size-4" />
            Link ekle
          </Button>
        }
      />

      {searchable && (
        <div className="relative mb-4 max-w-md">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" />
          <Input type="search" aria-label="Linklerde ara" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Ara…" className="pl-9" />
        </div>
      )}

      {!links.loaded ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <div className="skeleton h-20" />
          <div className="skeleton h-20" />
        </div>
      ) : links.rows.length === 0 ? (
        <EmptyState icon={<LinksIcon />} title="Henüz link yok" hint="Unutmak istemediğin ilk proje adresini ekle." />
      ) : list.length === 0 ? (
        <EmptyState icon={<LinksIcon />} title="Eşleşen link yok" />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {list.map((link) => (
            <li key={link.id} className="min-w-0">
              <Card className="h-full">
                <SwipeRow
                  className="h-full rounded-2xl"
                  actions={[
                    { label: "Düzenle", icon: <Pencil className="size-4" />, tone: "muted", onClick: () => setEditing(link) },
                    { label: "Sil", icon: <Trash2 className="size-4" />, tone: "danger", onClick: () => void deleteRow("project_links", link.id) },
                  ]}
                >
                  <div className="flex min-h-[76px] items-center gap-1 bg-surface pr-2">
                    <a href={link.url} target="_blank" rel="noopener noreferrer" draggable={false} className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4">
                      <SiteIcon key={iconSrc(link)} title={link.title} src={iconSrc(link)} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          {link.pinned && <Pin role="img" aria-label="Sabitlendi" className="size-3.5 shrink-0 text-accent-text" />}
                          <span className="truncate text-sm font-medium">{link.title}</span>
                        </span>
                        <span className="block truncate text-xs text-accent-text">{displayUrl(link.url)}</span>
                        {link.note && <span className="block truncate text-xs text-faint">{link.note}</span>}
                      </span>
                    </a>
                    <IconButton label="Linki kopyala" onClick={() => void copy(link.url)}>
                      <Copy className="size-4" />
                    </IconButton>
                    <IconButton label="Düzenle" onClick={() => setEditing(link)}>
                      <Pencil className="size-4" />
                    </IconButton>
                  </div>
                </SwipeRow>
              </Card>
            </li>
          ))}
        </ul>
      )}

      {editing && <LinkModal key={editing === "new" ? "new" : editing.id} link={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

const iconSrc = (link: ProjectLink) => `/api/links/icon?id=${link.id}&v=${shortHash(link.url)}`;

function LinkModal({ link, onClose }: { link: ProjectLink | null; onClose: () => void }) {
  const [title, setTitle] = useState(link?.title ?? "");
  const [address, setAddress] = useState(link?.url ?? "");
  const [note, setNote] = useState(link?.note ?? "");
  const [pinned, setPinned] = useState(link?.pinned ?? false);
  const url = normalizeUrl(address);

  async function save() {
    if (!url) return;
    const values = { title: title.trim() || new URL(url).hostname.slice(0, 120), url, note: note.trim(), pinned };
    onClose();
    if (link) await updateRow("project_links", link.id, values);
    else await insertRow("project_links", values);
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={link ? "Linki düzenle" : "Link ekle"}
      footer={
        <>
          {link && (
            <Button
              variant="ghost"
              className="mr-auto"
              onClick={() => {
                onClose();
                void deleteRow("project_links", link.id);
              }}
            >
              <Trash2 className="size-4" />
              Sil
            </Button>
          )}
          <Button onClick={onClose}>Vazgeç</Button>
          <Button variant="primary" onClick={save} disabled={!url}>
            Kaydet
          </Button>
        </>
      }
    >
      <Field label="Ad">
        <Input autoFocus maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="örn. Portfolyo sitem" />
      </Field>
      <Field label="Link">
        <Input
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={2000}
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="site.vercel.app"
        />
      </Field>
      {address.trim() && !url && (
        <p role="alert" className="text-xs text-danger">
          Geçerli bir web adresi yaz.
        </p>
      )}
      <Field label="Not">
        <Input maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium">Başa sabitle</span>
        <Switch label="Başa sabitle" checked={pinned} onChange={setPinned} />
      </div>
    </Modal>
  );
}
