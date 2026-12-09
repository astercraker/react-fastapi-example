import { useMemo, useRef, useState } from "react";
import { geoEqualEarth, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import type { GeometryCollection, Topology } from "topojson-specification";
import countriesTopo from "world-atlas/countries-110m.json";
import isoCountries from "i18n-iso-countries";
import { countryName } from "./countryName";

export type CountryStat = {
  code: string | null;
  visits: number;
  visitors: number;
};

const WIDTH = 960;
const HEIGHT = 470;
const STEPS = 5;
const ANTARCTICA = "010";

type CountryFeature = Feature<Geometry, { name: string }>;

const topology = countriesTopo as unknown as Topology<{
  countries: GeometryCollection<{ name: string }>;
}>;

const countries = (
  feature(topology, topology.objects.countries) as FeatureCollection<
    Geometry,
    { name: string }
  >
).features.filter((f) => f.id !== ANTARCTICA) as CountryFeature[];

const projection = geoEqualEarth().fitSize([WIDTH, HEIGHT], {
  type: "FeatureCollection",
  features: countries,
});
const pathFor = geoPath(projection);
const shapes = countries.map((f) => ({
  id: String(f.id ?? ""),
  name: f.properties.name,
  d: pathFor(f) ?? "",
}));

/**
 * Escalón 1..STEPS en escala logarítmica: con pocos países muy visitados y
 * muchos con 1-2 visitas, una escala lineal pintaría casi todo igual.
 */
function stepFor(visits: number, max: number): number {
  if (visits <= 0) return 0;
  if (max <= 1) return STEPS;
  const t = Math.log(visits) / Math.log(max);
  return Math.min(STEPS, Math.floor(t * STEPS) + 1);
}

type Hover = {
  key: string;
  x: number;
  y: number;
  name: string;
  stat?: CountryStat;
};

function VisitorMap({ stats }: { stats: CountryStat[] }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<Hover | null>(null);

  const byNumeric = useMemo(() => {
    const map = new Map<string, CountryStat>();
    for (const s of stats) {
      if (!s.code) continue;
      const numeric = isoCountries.alpha2ToNumeric(s.code);
      if (numeric) map.set(numeric, s);
    }
    return map;
  }, [stats]);

  const max = useMemo(
    () => stats.reduce((m, s) => (s.code ? Math.max(m, s.visits) : m), 0),
    [stats],
  );

  function onMove(
    e: React.PointerEvent,
    key: string,
    name: string,
    stat?: CountryStat,
  ) {
    const box = wrapRef.current?.getBoundingClientRect();
    if (!box) return;
    setHover({ key, x: e.clientX - box.left, y: e.clientY - box.top, name, stat });
  }

  return (
    <div className="flex flex-col gap-3">
      <div ref={wrapRef} className="relative">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="w-full h-auto block"
          role="img"
          aria-label="Mapa del mundo coloreado según la cantidad de visitas por país"
          onPointerLeave={() => setHover(null)}
        >
          {shapes.map((s) => {
            const stat = byNumeric.get(s.id);
            const step = stat ? stepFor(stat.visits, max) : 0;
            const key = s.id || s.name;
            const active = hover?.key === key;
            return (
              <path
                key={key}
                d={s.d}
                fill={step ? `var(--map-${step})` : "var(--map-empty)"}
                stroke={active ? "var(--text-h)" : "var(--code-bg)"}
                strokeWidth={active ? 1.5 : 0.6}
                strokeLinejoin="round"
                onPointerMove={(e) =>
                  onMove(e, key, stat ? countryName(stat.code) : s.name, stat)
                }
              />
            );
          })}
        </svg>

        {hover && (
          <div
            role="tooltip"
            className="pointer-events-none absolute z-10 rounded-lg px-3 py-2 text-[13px] leading-snug whitespace-nowrap"
            style={{
              left: hover.x,
              top: hover.y,
              transform: `translate(${
                hover.x > (wrapRef.current?.clientWidth ?? 0) / 2
                  ? "calc(-100% - 12px)"
                  : "12px"
              }, -50%)`,
              background: "var(--bg)",
              border: "1px solid var(--border)",
              boxShadow: "var(--shadow)",
            }}
          >
            <div className="font-semibold text-[var(--text-h)]">
              {hover.name}
            </div>
            {hover.stat ? (
              <div className="text-[var(--text)] tabular-nums">
                {hover.stat.visits.toLocaleString("es")} visitas ·{" "}
                {hover.stat.visitors.toLocaleString("es")} visitantes
              </div>
            ) : (
              <div className="text-[var(--text)]">Sin visitas</div>
            )}
          </div>
        )}
      </div>

      {max > 0 && (
        <div
          className="flex items-center gap-2 self-end text-[12px] text-[var(--text)] tabular-nums"
          aria-hidden="true"
        >
          <span>1</span>
          <div className="flex gap-[2px]">
            {Array.from({ length: STEPS }, (_, i) => (
              <span
                key={i}
                className="block w-7 h-2.5 first:rounded-l-[4px] last:rounded-r-[4px]"
                style={{ background: `var(--map-${i + 1})` }}
              />
            ))}
          </div>
          <span>{max.toLocaleString("es")} visitas</span>
        </div>
      )}
    </div>
  );
}

export default VisitorMap;
