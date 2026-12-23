-- Son bilinen TL nakit bakiyesi; varlık tutarı veya fiyat değişimi değildir.
alter table public.settings
  add column if not exists portfolio_cash_try numeric check (portfolio_cash_try >= 0),
  add column if not exists portfolio_cash_checked_at timestamptz;
