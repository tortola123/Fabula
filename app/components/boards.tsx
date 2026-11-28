"use client";

// The five board kinds, drawn in the Fabula (Figma) style. Used by the live session,
// the presenter view and the audience view.

import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState } from "react";
import type { Board, EquationMode, Item, Link, MapNode, Panel, Picture, Stage, Step, Tile } from "../../lib/types";
import { EditCtx, act, useItemProps } from "./app";

/* ---------------- Shared bits ---------------- */

// Optional translation of labels (live interpretation: "translate words in pictures").
export const LabelCtx = createContext<(s: string) => string>((s) => s);
const useT = () => useContext(LabelCtx);

const isFresh = (i: { createdAt: number }) => Date.now() - i.createdAt < 2200;

function tilt(id: string, max = 2.4) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return (((h % 1000) / 1000) * 2 - 1) * max;
}
export const rotStyle = (id: string, max?: number) => ({ ["--r" as any]: `${tilt(id, max).toFixed(2)}deg` }) as React.CSSProperties;

export const labelOf = (i: Item) => (i.kind === "panel" || i.kind === "step" ? i.title : i.kind === "tile" ? i.caption : i.label);

// A picture: icon-style art is shown whole on a soft background; photos fill the frame.
export function Art({ image, alt, fallback, big }: { image?: Picture; alt: string; fallback?: string; big?: boolean }) {
  if (image?.status === "ready" && image.url) {
    const icon = image.source === "iconify";
    return (
      <>
        <img className={`art ${icon ? `icon style-${image.style ?? "cartoons"}` : "photo-img"} ${big ? "big" : ""}`} src={image.url} alt={alt} />
        {image.credit && !icon && <Credit image={image} />}
      </>
    );
  }
  return (
    <div className="art-wait">
      {image?.status === "pending" ? (
        <>
          <span className="spinner" aria-hidden />
          <span>Finding a picture for “{image.search ?? alt}”…</span>
        </>
      ) : (
        <span className="fallback">{fallback ?? ""}</span>
      )}
    </div>
  );
}

// Credit line. Unsplash needs "Photo by <name> on Unsplash" with both names linked.
export function Credit({ image }: { image: Picture }) {
  const stop = (e: React.MouseEvent) => e.stopPropagation();
  const m = image.source === "unsplash" ? image.credit!.match(/^Photo by (.+) on Unsplash$/) : null;
  return (
    <span className="credit" title={image.credit} onClick={stop}>
      {m ? (
        <>
          Photo by <a href={image.link} target="_blank" rel="noreferrer">{m[1]}</a> on{" "}
          <a href={image.sourceLink} target="_blank" rel="noreferrer">Unsplash</a>
        </>
      ) : image.link ? (
        <a href={image.link} target="_blank" rel="noreferrer">© {image.credit}</a>
      ) : (
        <>© {image.credit}</>
      )}
    </span>
  );
}

// "a^2 + b_2" -> a² + b₂ as real superscript/subscript elements.
export function MathText({ text }: { text: string }) {
  const parts: React.ReactNode[] = [];
  const re = /(\^|_)(\{[^}]*\}|[A-Za-z0-9+\-]+)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  const pretty = (s: string) => s.replace(/\*/g, "×").replace(/sqrt/g, "√").replace(/->/g, "→").replace(/<=/g, "≤").replace(/>=/g, "≥");
  while ((m = re.exec(text))) {
    parts.push(pretty(text.slice(last, m.index)));
    const body = m[2].replace(/^\{|\}$/g, "");
    parts.push(m[1] === "^" ? <sup key={k++}>{body}</sup> : <sub key={k++}>{body}</sub>);
    last = m.index + m[0].length;
  }
  parts.push(pretty(text.slice(last)));
  return <>{parts}</>;
}

/* ---------------- Hand-drawn ink arrows ---------------- */

type InkPath = { id: string; d: string; head: string; lx: number; ly: number; label?: string };

function useInk(deps: unknown[], zoom: number, mode: "map" | "flow") {
  const ref = useRef<HTMLDivElement>(null);
  const [paths, setPaths] = useState<InkPath[]>([]);
  const linksRef = useRef<Link[]>([]);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  const measure = useCallback(() => {
    const root = ref.current;
    if (!root) return;
    const z = zoomRef.current || 1;
    const box = root.getBoundingClientRect();
    const rectOf = (id: string) => {
      const el = root.querySelector(`[data-id="${id}"]`) as HTMLElement | null;
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: (r.left - box.left) / z, y: (r.top - box.top) / z, w: r.width / z, h: r.height / z };
    };
    const out: InkPath[] = [];
    for (const l of linksRef.current) {
      const a = rectOf(l.from);
      const c = rectOf(l.to);
      if (!a || !c) continue;
      const ac = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
      const cc = { x: c.x + c.w / 2, y: c.y + c.h / 2 };
      const sameRow = a.y < c.y + c.h && c.y < a.y + a.h;
      const horizontal = mode === "flow" ? sameRow : Math.abs(cc.x - ac.x) > Math.abs(cc.y - ac.y);
      const pad = 8;
      let x1: number, y1: number, x2: number, y2: number, c1x: number, c1y: number, c2x: number, c2y: number;
      if (horizontal) {
        const right = cc.x > ac.x;
        x1 = right ? a.x + a.w + pad : a.x - pad; y1 = ac.y;
        x2 = right ? c.x - pad : c.x + c.w + pad; y2 = cc.y;
        const mx = (x1 + x2) / 2;
        c1x = mx; c1y = y1; c2x = mx; c2y = y2;
      } else {
        const down = cc.y > ac.y;
        x1 = ac.x; y1 = down ? a.y + a.h + pad : a.y - pad;
        x2 = cc.x; y2 = down ? c.y - pad : c.y + c.h + pad;
        const my = (y1 + y2) / 2;
        c1x = x1; c1y = my; c2x = x2; c2y = my;
      }
      const d = `M${x1.toFixed(1)},${y1.toFixed(1)} C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`;
      let dx = x2 - c2x, dy = y2 - c2y;
      const len = Math.hypot(dx, dy) || 1;
      dx /= len; dy /= len;
      const L = 12, A = 0.5;
      const hx1 = x2 - L * (dx * Math.cos(A) - dy * Math.sin(A));
      const hy1 = y2 - L * (dy * Math.cos(A) + dx * Math.sin(A));
      const hx2 = x2 - L * (dx * Math.cos(-A) - dy * Math.sin(-A));
      const hy2 = y2 - L * (dy * Math.cos(-A) + dx * Math.sin(-A));
      const head = `M${hx1.toFixed(1)},${hy1.toFixed(1)} L${x2.toFixed(1)},${y2.toFixed(1)} L${hx2.toFixed(1)},${hy2.toFixed(1)}`;
      out.push({ id: l.id, d, head, lx: (x1 + x2) / 2, ly: (y1 + y2) / 2 - 8, label: l.label });
    }
    setPaths(out);
  }, [mode]);

  useLayoutEffect(() => {
    measure();
    const t = setTimeout(measure, 650);
    const iv = setInterval(measure, 1000);
    window.addEventListener("resize", measure);
    return () => {
      clearTimeout(t);
      clearInterval(iv);
      window.removeEventListener("resize", measure);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, zoom]);

  const layer = (
    <svg className="ink">
      {paths.map((p) => (
        <g key={p.id}>
          <path className="line" d={p.d} pathLength={1} />
          <path className="head" d={p.head} />
          {p.label && (
            <text x={p.lx} y={p.ly} textAnchor="middle">
              {p.label}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
  return { ref, layer, setLinks: (l: Link[]) => (linksRef.current = l) };
}

/* ---------------- Sticky Board (problem map): notes around the main idea ---------------- */

const ROLE_TAG: Record<MapNode["role"], string> = { problem: "Main idea", cause: "Cause", effect: "Effect", fix: "Fix", actor: "Who", idea: "Idea" };

function Sticky({ n }: { n: MapNode }) {
  const ed = useItemProps();
  const T = useT();
  const main = n.role === "problem";
  return (
    <div data-id={n.id} {...ed(n)} className={`note role-${n.role} ${main ? "main" : ""} ${isFresh(n) ? "fresh" : ""}`} style={rotStyle(n.id, main ? 0.8 : 2.2)}>
      {main ? <span className="kick">MAIN IDEA</span> : n.image?.status === "ready" && n.image.url ? <img className="nicon" src={n.image.url} alt="" /> : null}
      <div className="lbl">{T(n.label)}</div>
      {n.detail && <div className="det">{T(n.detail)}</div>}
    </div>
  );
}

export function StickyBoard({ board, zoom = 1 }: { board: Board; zoom?: number }) {
  const nodes = board.items.filter((i): i is MapNode => i.kind === "node");
  const by = (r: MapNode["role"][]) => nodes.filter((n) => r.includes(n.role));
  const { ref, layer, setLinks } = useInk([board.updatedAt, board.items.length, board.links.length], zoom, "map");
  setLinks(board.links);
  const main = by(["problem"]);
  return (
    <div className="canvas sticky-board" ref={ref}>
      {layer}
      <div className="sb-top">{by(["idea", "actor"]).map((n) => <Sticky key={n.id} n={n} />)}</div>
      <div className="sb-mid">
        <div className="sb-col">{by(["cause"]).map((n) => <Sticky key={n.id} n={n} />)}</div>
        <div className="sb-center">{main.length ? main.map((n) => <Sticky key={n.id} n={n} />) : null}</div>
        <div className="sb-col">{by(["effect"]).map((n) => <Sticky key={n.id} n={n} />)}</div>
      </div>
      <div className="sb-bottom">{by(["fix"]).map((n) => <Sticky key={n.id} n={n} />)}</div>
    </div>
  );
}

/* ---------------- Storyboard: one scene at a time + scene strip ---------------- */

export const scenesOf = (b: Board) => b.items.filter((i): i is Panel | Tile => i.kind === "panel" || i.kind === "tile");

export function SceneView({ scene, index, total, building, audience }: { scene: Panel | Tile; index: number; total: number; building?: boolean; audience?: boolean }) {
  const T = useT();
  const ed = useItemProps();
  const title = scene.kind === "panel" ? scene.title : scene.caption;
  const headline = scene.kind === "panel" ? scene.caption : scene.caption;
  const layout = scene.kind === "panel" ? scene.layout ?? (scene.points?.length ? "steps" : "picture") : "picture";
  const translated = T(headline) !== headline;
  return (
    <div className={`scene layout-${layout} ${audience ? "audience" : ""}`}>
      <div className="scene-top">
        <span className="kicker">SCENE {index + 1} · {T(title).toUpperCase()}</span>
        {building && <span className="building">● Building as you speak</span>}
      </div>
      {layout === "title" ? (
        <div className="title-card" {...(audience ? {} : ed(scene))}>
          <h2>{T(title)}</h2>
          {headline !== title && <p>{T(headline)}</p>}
        </div>
      ) : (
        <>
          <h2 className="headline">{T(headline)}</h2>
          {translated && <div className="original">Original: {headline}</div>}
          {layout === "steps" && scene.kind === "panel" && scene.points?.length ? (
            <div className="points">
              {scene.points.map((p, k) => (
                <div key={k} className="point">
                  <div className={`pic tint-${k % 4}`}>
                    <Art image={p.image} alt={p.text} />
                  </div>
                  <div className="pcap">
                    <span className="num">{k + 1}</span>
                    <span>{T(p.text)}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className={`bigpic tint-${index % 4}`} {...(audience ? {} : ed(scene))}>
              <Art image={scene.image} alt={title} fallback={scene.kind === "panel" ? scene.emoji : undefined} big />
            </div>
          )}
        </>
      )}
      {!audience && scene.kind === "panel" && scene.characters?.length ? (
        <div className="chars">{scene.characters.map((c) => <span key={c} className="chip">{c}</span>)}</div>
      ) : null}
      <span className="sr-only">Scene {index + 1} of {total}</span>
    </div>
  );
}

// Storyboard as a grid of 3:4 vertical cards: picture on top, scene number + title below (Figma: Storyboard, canvas style).
const CARD_TONES = ["pink", "mint", "sky", "butter"] as const;

export function SceneCards({
  board,
  current,
  listening,
  onPick,
  onEdit,
}: {
  board: Board;
  current: number;
  listening: boolean;
  onPick: (i: number) => void;
  onEdit?: (id: string) => void;
}) {
  const scenes = scenesOf(board);
  const T = useT();
  return (
    <ol className="fb-scenes" aria-label="Scenes">
      {scenes.map((s, i) => {
        const title = s.kind === "panel" ? s.title : s.caption;
        const isTitleCard = s.kind === "panel" && s.layout === "title";
        // A scene told as steps has one picture per point: show the first ready one.
        const pic = s.image?.status === "ready" ? s.image : s.kind === "panel" ? s.points?.find((p) => p.image?.status === "ready")?.image ?? s.image : s.image;
        return (
          <li key={s.id} className={isFresh(s) ? "fresh" : ""}>
            <button
              type="button"
              className={`fb-scene fb-tone-${CARD_TONES[i % CARD_TONES.length]} ${i === current ? "on" : ""}`}
              onClick={(e) => {
                e.stopPropagation();
                onPick(i);
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                onEdit?.(s.id);
              }}
              aria-current={i === current ? "true" : undefined}
              title="Click to select, double-click to edit"
            >
              <div className="fb-scene-pic">
                <span className="fb-scene-num">{String(i + 1).padStart(2, "0")}</span>
                {isTitleCard ? (
                  <span className="fb-scene-titlecard">{T(title)}</span>
                ) : (
                  <Art image={pic} alt={title} fallback={s.kind === "panel" ? s.emoji : undefined} />
                )}
              </div>
              <div className="fb-scene-text">
                <span className="fb-scene-title">{T(title)}</span>
                {s.kind === "panel" && s.caption && s.caption !== s.title && <span className="fb-scene-cap">{T(s.caption)}</span>}
              </div>
            </button>
          </li>
        );
      })}
      {listening && (
        <li aria-hidden>
          <div className="fb-scene next">
            <div className="fb-scene-pic">
              <span className="fb-scene-num">{String(scenes.length + 1).padStart(2, "0")}</span>
              <span className="fb-scene-wait">Up next…</span>
            </div>
            <div className="fb-scene-text">
              <span className="fb-scene-title">Keep talking</span>
            </div>
          </div>
        </li>
      )}
    </ol>
  );
}

export function SceneStrip({ board, current, listening, onPick }: { board: Board; current: number; listening: boolean; onPick: (i: number) => void }) {
  const scenes = scenesOf(board);
  const T = useT();
  return (
    <div className="strip">
      {scenes.map((s, i) => (
        <button key={s.id} className={`thumb ${i === current ? "on" : ""}`} onClick={() => onPick(i)}>
          <div className={`tmini tint-${i % 4}`}>
            {s.kind === "panel" && s.layout === "title" ? (
              <span className="tt">{T(s.title)}</span>
            ) : s.image?.status === "ready" && s.image.url ? (
              <img src={s.image.url} alt="" className={s.image.source === "iconify" ? "icon" : ""} />
            ) : null}
          </div>
          <small>Scene {i + 1}</small>
          <div className="tname">{T(s.kind === "panel" ? s.title : s.caption)}</div>
        </button>
      ))}
      {listening && (
        <div className="thumb next">
          <div className="tmini" />
          <small>Scene {scenes.length + 1}</small>
          <div className="tname">Up next…</div>
        </div>
      )}
    </div>
  );
}

/* ---------------- Maths steps: equations drawn live, typed, or left for your pen ---------------- */

export function Notebook({ board }: { board: Board }) {
  const steps = board.items.filter((i): i is Step => i.kind === "step");
  const ed = useItemProps();
  const { select } = useContext(EditCtx);
  const T = useT();
  const mode: EquationMode = board.equations ?? "drawn";
  return (
    <div className={`notebook eq-${mode}`}>
      {steps.map((s, idx) => {
        const now = idx === steps.length - 1 && isFresh(s);
        return (
          <div key={s.id} {...ed(s)} className={`eqcard ${now ? "drawing" : ""} ${isFresh(s) ? "fresh" : ""}`}>
            <div className="eqhead">
              <span className="circ">{idx + 1}</span>
              <span className="eqtitle">{T(s.title)}</span>
              {now && <span className="now">● DRAWING NOW</span>}
            </div>
            {s.math && (
              <div className="math">
                <MathText text={s.math} />
                {mode === "drawn" && now && <span className="pen">✎</span>}
              </div>
            )}
            {s.explanation && <p>{T(s.explanation)}</p>}
            {mode === "pen" && <div className="penroom">Your pen: add your own working here</div>}
          </div>
        );
      })}
      {board.answer && (
        <div className="answerline" onClick={(e) => { e.stopPropagation(); select("answer"); }}>
          <small>Answer</small>
          <span className="hl" key={board.answer}><MathText text={board.answer} /></span>
        </div>
      )}
    </div>
  );
}

/* ---------------- Plan flow: index cards with owners ---------------- */

const BANDS = ["#3b3ae8", "#ffd64a", "#7bc96f", "#ff8fb1", "#5bb8f5", "#c9a4ff"];

export function Flow({ board, zoom = 1 }: { board: Board; zoom?: number }) {
  const stages = board.items.filter((i): i is Stage => i.kind === "stage");
  const ed = useItemProps();
  const T = useT();
  const { ref, layer, setLinks } = useInk([board.updatedAt, board.items.length, board.links.length], zoom, "flow");
  setLinks(board.links);
  return (
    <div className="canvas" ref={ref}>
      {layer}
      <div className="flow">
        {stages.map((s, idx) => (
          <div key={s.id} data-id={s.id} {...ed(s)} className={`icard ${isFresh(s) ? "fresh" : ""}`} style={rotStyle(s.id, 1.4)}>
            <div className="band" style={{ background: BANDS[idx % BANDS.length] }} />
            <div className="in">
              <div className="no">
                Stage {idx + 1}
                {s.image?.status === "ready" && s.image.url && <img className="nicon" src={s.image.url} alt="" />}
              </div>
              <div className="lbl">{T(s.label)}</div>
              {s.detail && <div className="det">{T(s.detail)}</div>}
              {s.owner && <span className="owner">{s.owner}</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- Vision board: collage ---------------- */

export function Vision({ board }: { board: Board }) {
  const tiles = board.items.filter((i): i is Tile => i.kind === "tile");
  const ed = useItemProps();
  const T = useT();
  return (
    <div className="vision">
      {tiles.map((t, idx) => (
        <div key={t.id} {...ed(t)} className={`vtile ${isFresh(t) ? "fresh" : ""}`} style={rotStyle(t.id, 2.5)}>
          <div className={`vpic tint-${idx % 4}`}>
            <Art image={t.image} alt={t.caption} />
          </div>
          <div className="vcap">{T(t.caption)}</div>
        </div>
      ))}
    </div>
  );
}

/* ---------------- Whole board for a type ---------------- */

export function BoardBody({ board, zoom = 1, scene, listening }: { board: Board; zoom?: number; scene?: number; listening?: boolean }) {
  if (board.type === "map") return <StickyBoard board={board} zoom={zoom} />;
  if (board.type === "steps") return <Notebook board={board} />;
  if (board.type === "flow") return <Flow board={board} zoom={zoom} />;
  if (board.type === "vision") return <Vision board={board} />;
  const scenes = scenesOf(board);
  if (!scenes.length) return null;
  const i = Math.min(scene ?? scenes.length - 1, scenes.length - 1);
  return <SceneView scene={scenes[i]} index={i} total={scenes.length} building={listening && i === scenes.length - 1} />;
}

export { act };
