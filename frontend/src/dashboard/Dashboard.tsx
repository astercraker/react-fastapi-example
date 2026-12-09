import { useEffect, useState } from "react";
import ThemeToggle from "../core/components/ThemeToggle";
import { API_URL } from "../core/lib/api";
import VisitorMap, { type CountryStat } from "./VisitorMap";
import { countryName } from "./countryName";

type Stats = {
  days: number;
  total_visits: number;
  total_visitors: number;
  countries: CountryStat[];
};

type Load =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; stats: Stats };

const PERIODS = [7, 30, 90, 365] as const;
const TOP = 10;

function GlobeIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18" />
      <path d="M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18Z" />
    </svg>
  );
}

function LogsIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M4 5h16M4 10h16M4 15h10M4 20h7" />
      <circle cx="18" cy="18" r="3" />
      <path d="m20.2 20.2 1.8 1.8" />
    </svg>
  );
}

function Panel({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="w-full rounded-2xl p-6"
      style={{
        background: "var(--code-bg)",
        border: "1px solid var(--border)",
      }}
    >
      {children}
    </div>
  );
}

function StatTile({ label, value }: { label: string; value: number }) {
  return (
    <Panel>
      <div className="text-[13px] text-[var(--text)]">{label}</div>
      <div className="text-[28px] font-semibold text-[var(--text-h)] tabular-nums tracking-[-0.5px]">
        {value.toLocaleString("es")}
      </div>
    </Panel>
  );
}

function CountryList({ stats }: { stats: Stats }) {
  const top = stats.countries.slice(0, TOP);
  const rest = stats.countries.slice(TOP);
  const rows = rest.length
    ? [
        ...top,
        {
          code: "__rest",
          visits: rest.reduce((n, c) => n + c.visits, 0),
          visitors: rest.reduce((n, c) => n + c.visitors, 0),
        },
      ]
    : top;
  const max = Math.max(...rows.map((r) => r.visits));

  return (
    <table className="w-full text-[14px] border-collapse">
      <caption className="sr-only">Visitas por país</caption>
      <thead>
        <tr className="text-[12px] text-[var(--text)] text-left">
          <th className="font-normal pb-2">País</th>
          <th className="font-normal pb-2 w-[40%]">
            <span className="sr-only">Proporción</span>
          </th>
          <th className="font-normal pb-2 text-right">Visitas</th>
          <th className="font-normal pb-2 text-right pl-4">Visitantes</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.code ?? "unknown"} className="border-t border-[var(--border)]">
            <td className="py-2 pr-3 text-[var(--text-h)]">
              {r.code === "__rest"
                ? `Otros ${rest.length} países`
                : countryName(r.code)}
            </td>
            <td className="py-2">
              <div
                className="h-2 rounded-r-[4px]"
                style={{
                  width: `${Math.max(2, (r.visits / max) * 100)}%`,
                  background: "var(--accent)",
                }}
              />
            </td>
            <td className="py-2 text-right tabular-nums text-[var(--text-h)]">
              {r.visits.toLocaleString("es")}
            </td>
            <td className="py-2 text-right tabular-nums pl-4 text-[var(--text)]">
              {r.visitors.toLocaleString("es")}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Dashboard() {
  const [days, setDays] = useState<number>(30);
  const [load, setLoad] = useState<Load>({ status: "loading" });

  useEffect(() => {
    const ctrl = new AbortController();
    setLoad({ status: "loading" });
    fetch(`${API_URL}/stats/countries?days=${days}`, { signal: ctrl.signal })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(
            res.status === 503
              ? "La base de datos no está configurada en el backend."
              : `El servidor respondió ${res.status}.`,
          );
        }
        setLoad({ status: "ready", stats: (await res.json()) as Stats });
      })
      .catch((err: unknown) => {
        if (ctrl.signal.aborted) return;
        setLoad({
          status: "error",
          message:
            err instanceof Error ? err.message : "No se pudieron cargar los datos.",
        });
      });
    return () => ctrl.abort();
  }, [days]);

  const stats = load.status === "ready" ? load.stats : null;
  const knownCountries = stats?.countries.filter((c) => c.code).length ?? 0;

  return (
    <>
      <nav className="flex items-center justify-between px-8 py-[18px] border-b border-[var(--border)]">
        <div className="flex items-center gap-2.5">
          <div className="w-[26px] h-[26px] rounded-[7px] bg-[var(--accent)] flex items-center justify-center text-white text-[13px] font-semibold">
            P
          </div>
          <span className="font-semibold text-[16px] text-[var(--text-h)] tracking-[-0.2px]">
            Dashboard
          </span>
        </div>
        <div className="flex items-center gap-4">
          <a
            href="/dashboard/logs"
            className="flex items-center gap-1.5 text-[14px] text-[var(--text)] hover:text-[var(--text-h)] transition-colors"
            title="Reporte de GoAccess generado desde los logs de Caddy"
          >
            <LogsIcon className="w-4 h-4" />
            Logs de tráfico
          </a>
          <ThemeToggle />
        </div>
      </nav>

      <main className="flex-1 flex flex-col items-center gap-6 px-6 py-12">
        <div className="w-full max-w-[960px] flex flex-wrap items-end justify-between gap-4">
          <div className="flex items-center gap-4">
            <div
              className="w-12 h-12 rounded-full flex items-center justify-center shrink-0"
              style={{
                background:
                  "radial-gradient(circle at 50% 40%, color-mix(in srgb, var(--accent) 35%, transparent), transparent 70%)",
                border: "1px solid var(--accent-border)",
              }}
            >
              <GlobeIcon className="w-6 h-6 text-[var(--accent)]" />
            </div>
            <div>
              <h1 className="!text-[28px] !my-0">Visitantes por país</h1>
              <p className="text-[14px] text-[var(--text)]">
                De dónde visitan la landing.
              </p>
            </div>
          </div>

          <div
            role="group"
            aria-label="Periodo"
            className="flex rounded-lg p-0.5 text-[13px]"
            style={{ border: "1px solid var(--border)" }}
          >
            {PERIODS.map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={days === p}
                onClick={() => setDays(p)}
                className="px-3 py-1.5 rounded-md cursor-pointer tabular-nums"
                style={
                  days === p
                    ? { background: "var(--accent-bg)", color: "var(--text-h)" }
                    : { color: "var(--text)" }
                }
              >
                {p === 365 ? "1 año" : `${p} días`}
              </button>
            ))}
          </div>
        </div>

        {load.status === "error" && (
          <div className="w-full max-w-[960px]">
            <Panel>
              <p className="text-[14px] text-[var(--text-h)]">
                No se pudieron cargar las estadísticas.
              </p>
              <p className="text-[13px] text-[var(--text)]">{load.message}</p>
            </Panel>
          </div>
        )}

        {load.status !== "error" && (
          <div
            className="w-full max-w-[960px] flex flex-col gap-6"
            aria-busy={load.status === "loading"}
            style={{ opacity: load.status === "loading" ? 0.6 : 1 }}
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <StatTile label="Visitas" value={stats?.total_visits ?? 0} />
              <StatTile
                label="Visitantes únicos por día"
                value={stats?.total_visitors ?? 0}
              />
              <StatTile label="Países" value={knownCountries} />
            </div>

            <Panel>
              <VisitorMap stats={stats?.countries ?? []} />
            </Panel>

            <Panel>
              {stats && stats.countries.length > 0 ? (
                <CountryList stats={stats} />
              ) : (
                <p className="text-[14px] text-[var(--text)] text-center py-6">
                  {load.status === "loading"
                    ? "Cargando…"
                    : "Todavía no hay visitas en este periodo."}
                </p>
              )}
            </Panel>

            <p className="text-[12px] text-[var(--text)]">
              Un visitante se cuenta una vez por día: el identificador cambia
              cada 24 h y no se guarda la IP. Las recargas de la misma página en
              30 min cuentan como una visita. Geolocalización:{" "}
              <a
                href="https://db-ip.com"
                target="_blank"
                rel="noreferrer"
                className="underline"
              >
                IP Geolocation by DB-IP
              </a>
              .
            </p>
          </div>
        )}
      </main>
    </>
  );
}

export default Dashboard;
