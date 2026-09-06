import {
  BadgeDollarSign,
  Check,
  Copy,
  CreditCard,
  ExternalLink,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import type { ClientBalance, CreditPack, SaleRecord } from "@/lib/sales";
import {
  CREDITS_SQL,
  addPendingSale,
  confirmSale,
  createPack,
  creditsWallPrompt,
  deletePack,
  fetchBalances,
  loadPacks,
  loadSales,
  supabaseCreds,
} from "@/lib/sales";
import { cn } from "@/lib/utils";

const inputClass =
  "w-full rounded-lg border border-input bg-background px-3 py-2 text-[13px] outline-none transition-colors focus:border-primary/50";

export default function SalesPage() {
  const [packs, setPacks] = useState<CreditPack[]>(() => loadPacks());
  const [sales, setSales] = useState<SaleRecord[]>(() => loadSales());
  const [balances, setBalances] = useState<ClientBalance[] | null>(null);
  const [loadingBalances, setLoadingBalances] = useState<boolean>(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [showSql, setShowSql] = useState<boolean>(false);

  const [packName, setPackName] = useState<string>("");
  const [packCredits, setPackCredits] = useState<string>("100");
  const [packPrice, setPackPrice] = useState<string>("$5");
  const [packUrl, setPackUrl] = useState<string>("");

  const [saleEmail, setSaleEmail] = useState<string>("");
  const [salePackId, setSalePackId] = useState<string>("");

  const sbConnected = supabaseCreds() !== null;

  const refreshBalances = useCallback(async () => {
    if (!sbConnected) return;
    setLoadingBalances(true);
    try {
      setBalances(await fetchBalances());
    } catch (err) {
      toast.error((err as Error).message);
      setBalances(null);
    } finally {
      setLoadingBalances(false);
    }
  }, [sbConnected]);

  useEffect(() => {
    void refreshBalances();
  }, [refreshBalances]);

  const addPack = useCallback(() => {
    const credits = parseInt(packCredits, 10);
    if (!packName.trim() || !Number.isFinite(credits) || credits <= 0) {
      toast.error("Give the pack a name and a positive credit amount");
      return;
    }
    createPack(packName.trim(), credits, packPrice.trim() || "$?", packUrl.trim());
    setPacks(loadPacks());
    setPackName("");
    setPackUrl("");
    toast.success("Credit pack added");
  }, [packName, packCredits, packPrice, packUrl]);

  const removePack = useCallback((id: string) => {
    deletePack(id);
    setPacks(loadPacks());
  }, []);

  const recordSale = useCallback(() => {
    const pack = packs.find((p) => p.id === salePackId) ?? packs[0];
    if (!saleEmail.trim() || !pack) {
      toast.error("Enter the buyer's email and pick a pack");
      return;
    }
    addPendingSale(saleEmail.trim(), pack);
    setSales(loadSales());
    setSaleEmail("");
    toast.success("Sale recorded — confirm it to add the credits");
  }, [saleEmail, salePackId, packs]);

  const handleConfirm = useCallback(
    async (sale: SaleRecord) => {
      setConfirmingId(sale.id);
      try {
        const newBalance = await confirmSale(sale);
        setSales(loadSales());
        toast.success(`Confirmed — ${sale.clientEmail} now has ${newBalance} credits`);
        void refreshBalances();
      } catch (err) {
        toast.error((err as Error).message);
      } finally {
        setConfirmingId(null);
      }
    },
    [refreshBalances],
  );

  const copyText = useCallback(async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copied`);
    } catch {
      toast.error("Copy failed — select it manually");
    }
  }, []);

  const pending = sales.filter((s) => s.status === "pending").reverse();
  const confirmed = sales.filter((s) => s.status === "confirmed").reverse().slice(0, 10);

  return (
    <div className="relative mx-auto max-w-4xl overflow-y-auto px-6 py-10">
      <div className="grid-horizon pointer-events-none absolute inset-0 -z-10" />
      <div className="mb-1 flex items-center gap-2.5">
        <BadgeDollarSign className="h-6 w-6 text-primary" />
        <h1 className="font-display text-2xl font-bold">Sales</h1>
      </div>
      <p className="mb-8 max-w-2xl text-sm text-muted-foreground">
        Sell credits for your published apps — Stripe Payment Links (free account, no server) + your Supabase for
        balances. Honest note: Stripe can't ping a serverless app, so you confirm each sale here with one click.
      </p>

      {/* Setup */}
      <section className="panel-glass animate-fade-up mb-6 rounded-2xl border border-border p-5">
        <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          1 · One-time setup
        </h2>
        <ol className="list-decimal space-y-1.5 pl-5 text-[13px] leading-relaxed text-foreground/85">
          <li>
            Connect Supabase in Settings{" "}
            <span className={cn("font-semibold", sbConnected ? "text-emerald-400" : "text-rose-400")}>
              {sbConnected ? "— connected ✓" : "— not connected yet"}
            </span>
          </li>
          <li>
            Run the credits table SQL once in your Supabase SQL editor{" "}
            <button onClick={() => setShowSql((s) => !s)} className="text-primary hover:underline">
              {showSql ? "hide SQL" : "show SQL"}
            </button>
          </li>
          <li>
            Create Payment Links at{" "}
            <a
              href="https://dashboard.stripe.com/payment-links"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-primary hover:underline"
            >
              dashboard.stripe.com/payment-links <ExternalLink className="h-3 w-3" />
            </a>{" "}
            (one per pack) and paste them below.
          </li>
        </ol>
        {showSql && (
          <div className="relative mt-3">
            <pre className="overflow-x-auto rounded-xl border border-border bg-[#05060d] p-3 font-mono text-[11px] leading-relaxed text-cyan-100/80">
              {CREDITS_SQL}
            </pre>
            <button
              onClick={() => void copyText(CREDITS_SQL, "SQL")}
              className="absolute right-2 top-2 rounded-lg border border-border bg-background/80 p-1.5 text-muted-foreground hover:text-primary"
              aria-label="Copy SQL"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </section>

      {/* Packs */}
      <section className="panel-glass animate-fade-up mb-6 rounded-2xl border border-border p-5" style={{ animationDelay: "60ms" }}>
        <h2 className="mb-3 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          <CreditCard className="h-3.5 w-3.5 text-accent" /> 2 · Credit packs
        </h2>
        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <input value={packName} onChange={(e) => setPackName(e.target.value)} placeholder="Pack name (Starter)" className={inputClass} />
          <input value={packCredits} onChange={(e) => setPackCredits(e.target.value)} placeholder="Credits (100)" className={inputClass} />
          <input value={packPrice} onChange={(e) => setPackPrice(e.target.value)} placeholder="Price label ($5)" className={inputClass} />
          <input value={packUrl} onChange={(e) => setPackUrl(e.target.value)} placeholder="Stripe link https://buy.stripe.com/…" className={inputClass} />
        </div>
        <Button size="sm" onClick={addPack} className="h-8">
          <Plus className="mr-1.5 h-3.5 w-3.5" /> Add pack
        </Button>
        {packs.length > 0 && (
          <div className="mt-4 space-y-1.5">
            {packs.map((pack) => (
              <div key={pack.id} className="flex items-center gap-3 rounded-xl border border-border/60 bg-background/40 px-3 py-2 text-[12.5px]">
                <span className="font-semibold">{pack.name}</span>
                <span className="text-primary">{pack.credits} credits</span>
                <span className="text-muted-foreground">{pack.priceLabel}</span>
                {pack.stripeUrl ? (
                  <a href={pack.stripeUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] text-emerald-400 hover:underline">
                    Stripe link <ExternalLink className="h-3 w-3" />
                  </a>
                ) : (
                  <span className="text-[11px] text-amber-400">no link yet</span>
                )}
                <button onClick={() => removePack(pack.id)} className="ml-auto text-muted-foreground hover:text-rose-400" aria-label="Delete pack">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
        {packs.length > 0 && (
          <div className="mt-4 rounded-xl border border-primary/25 bg-primary/5 p-3">
            <div className="mb-1.5 text-[12px] font-semibold text-primary">3 · Add the credits wall to a project</div>
            <p className="mb-2 text-[11.5px] text-muted-foreground">
              Copy this prompt and paste it into any project's chat — the AI wires the wall (email sign-in, balance,
              paywall with your Stripe buttons) into that app.
            </p>
            <Button variant="outline" size="sm" className="h-7 text-[11px]" onClick={() => void copyText(creditsWallPrompt(packs), "Credits-wall prompt")}>
              <Copy className="mr-1.5 h-3 w-3" /> Copy credits-wall prompt
            </Button>
          </div>
        )}
      </section>

      {/* Sales to confirm */}
      <section className="panel-glass animate-fade-up mb-6 rounded-2xl border border-border p-5" style={{ animationDelay: "120ms" }}>
        <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          4 · Purchases
        </h2>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <input value={saleEmail} onChange={(e) => setSaleEmail(e.target.value)} placeholder="Buyer email (from Stripe receipt)" className={cn(inputClass, "max-w-64 flex-1")} />
          <select value={salePackId} onChange={(e) => setSalePackId(e.target.value)} className={cn(inputClass, "w-auto")}>
            {packs.length === 0 && <option value="">No packs yet</option>}
            {packs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.credits}cr
              </option>
            ))}
          </select>
          <Button size="sm" onClick={recordSale} disabled={packs.length === 0} className="h-8">
            <Plus className="mr-1.5 h-3.5 w-3.5" /> Record sale
          </Button>
        </div>
        {pending.length === 0 ? (
          <p className="py-2 text-[12px] text-muted-foreground">No pending purchases — when someone buys, record it here (Stripe emails you the receipt) and confirm to add credits.</p>
        ) : (
          <div className="space-y-1.5">
            {pending.map((sale) => (
              <div key={sale.id} className="flex items-center gap-3 rounded-xl border border-amber-400/25 bg-amber-400/5 px-3 py-2 text-[12.5px]">
                <span className="font-mono">{sale.clientEmail}</span>
                <span className="text-muted-foreground">{sale.packName} · {sale.credits}cr</span>
                <Button size="sm" onClick={() => void handleConfirm(sale)} disabled={confirmingId === sale.id} className="ml-auto h-7 text-[11px]">
                  {confirmingId === sale.id ? <Loader2 className="mr-1.5 h-3 w-3 animate-spin" /> : <Check className="mr-1.5 h-3 w-3" />}
                  Confirm — add credits
                </Button>
              </div>
            ))}
          </div>
        )}
        {confirmed.length > 0 && (
          <div className="mt-3 space-y-1">
            {confirmed.map((sale) => (
              <div key={sale.id} className="flex items-center gap-2 px-1 text-[11px] text-muted-foreground">
                <Check className="h-3 w-3 text-emerald-400" />
                {sale.clientEmail} · {sale.packName} · {sale.credits}cr · {new Date(sale.ts).toLocaleDateString()}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Balances */}
      <section className="panel-glass animate-fade-up rounded-2xl border border-border p-5" style={{ animationDelay: "180ms" }}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            <Users className="h-3.5 w-3.5 text-accent" /> Client balances
          </h2>
          <Button variant="outline" size="sm" onClick={() => void refreshBalances()} disabled={!sbConnected || loadingBalances} className="h-7 text-[11px]">
            {loadingBalances ? <Loader2 className="mr-1.5 h-3 w-3 animate-spin" /> : <RefreshCw className="mr-1.5 h-3 w-3" />}
            Refresh
          </Button>
        </div>
        {!sbConnected ? (
          <p className="py-2 text-[12px] text-muted-foreground">Connect Supabase in Settings to see balances.</p>
        ) : balances === null ? (
          <p className="py-2 text-[12px] text-muted-foreground">No data yet — run the setup SQL and confirm a sale.</p>
        ) : balances.length === 0 ? (
          <p className="py-2 text-[12px] text-muted-foreground">Table is ready — no clients yet.</p>
        ) : (
          <div className="space-y-1.5">
            {balances.map((client) => (
              <div key={client.email} className="flex items-center gap-3 rounded-xl border border-border/60 bg-background/40 px-3 py-2 text-[12.5px]">
                <span className="font-mono">{client.email}</span>
                <span className="ml-auto font-semibold text-primary">{client.balance} credits</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
