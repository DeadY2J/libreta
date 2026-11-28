"use client";

/**
 * Interfaz de Libreta: a la izquierda, el chat que simula WhatsApp (con micrófono);
 * a la derecha, la libreta. Toda la lógica vive en src/libreta (motor puro);
 * aquí solo se muestra y se guarda el estado en el navegador de quien usa la demo.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { responder, ejemplos } from "@/libreta/asistente";
import { negocios, negocioPorSlug, type ConfigNegocio } from "@/libreta/config";
import { validarInterpretacion } from "@/libreta/esquema";
import { caja, deudores, formatoDinero, gastosPorCategoria, rangoDias, saldoFiado, semanaDe } from "@/libreta/libreta";
import { marcarEnviado, proximosVencimientos, recordatoriosDeHoy } from "@/libreta/recordatorios";
import { resumenSemanal } from "@/libreta/resumen";
import { crearEstadoDemo } from "@/libreta/semilla";
import { simular } from "@/libreta/simulador";
import { fechaCorta, fechaLarga } from "@/libreta/texto/fechas";
import type { Estado } from "@/libreta/tipos";
import { cargarEstado, guardarEstado, hoyEn, leerAviso, CLAVE_ESTADO, CLAVE_AVISO } from "./almacen-navegador";

type Mensaje = { id: number; de: "dueno" | "libreta"; texto: string; hora: string; voz?: boolean };
type Pestana = "libreta" | "cobros" | "resumen" | "simulador";

const BANDERA: Record<string, string> = { AR: "🇦🇷", MX: "🇲🇽", ES: "🇪🇸", BR: "🇧🇷", CO: "🇨🇴" };

const horaActual = () => new Date().toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });

/** *negritas* de WhatsApp y enlaces de pago de prueba clicables. */
function Rico({ texto }: { texto: string }) {
  const partes = texto.split(/(\*[^*\n]+\*|(?:https?:\/\/[^\s]+)?\/pago\/prueba\?[^\s]+)/g);
  return (
    <>
      {partes.map((p, i) => {
        if (/^\*[^*]+\*$/.test(p)) return <strong key={i}>{p.slice(1, -1)}</strong>;
        // Solo enlaces de esta misma app (rutas relativas o el propio origen): nunca enlaces externos escritos en el chat.
        const propio = p.startsWith("/pago/prueba?") || (typeof window !== "undefined" && p.startsWith(`${window.location.origin}/pago/prueba?`));
        if (p.includes("/pago/prueba?") && propio)
          return (
            <a key={i} href={p} target="_blank" rel="noopener" className="break-all text-azul underline">
              enlace de pago (prueba)
            </a>
          );
        return <span key={i}>{p}</span>;
      })}
    </>
  );
}

type Reconocedor = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((ev: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
};

function crearReconocedor(): Reconocedor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Reconocedor; webkitSpeechRecognition?: new () => Reconocedor };
  const SR = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return SR ? new SR() : null;
}

function hablar(texto: string, locale: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return false;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(texto);
  u.lang = locale;
  const voz = window.speechSynthesis.getVoices().find((v) => v.lang === locale) ?? window.speechSynthesis.getVoices().find((v) => v.lang.startsWith("es"));
  if (voz) u.voice = voz;
  u.rate = 1;
  window.speechSynthesis.speak(u);
  return true;
}

export default function LibretaApp() {
  const [slug, setSlug] = useState(negocios[0].slug);
  const cfg = negocioPorSlug(slug) ?? negocios[0];
  const [hoy, setHoy] = useState<string | null>(null);
  const [estado, setEstado] = useState<Estado | null>(null);
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [texto, setTexto] = useState("");
  const [borradorVoz, setBorradorVoz] = useState("");
  const [escuchando, setEscuchando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [destacado, setDestacado] = useState<string | undefined>();
  const [pestana, setPestana] = useState<Pestana>("libreta");
  const [iaDisponible, setIaDisponible] = useState(false);
  const [pensando, setPensando] = useState(false);
  const [vozSoportada, setVozSoportada] = useState(true);
  const reconocedor = useRef<Reconocedor | null>(null);
  const finChat = useRef<HTMLDivElement>(null);
  const idMsg = useRef(1);

  const decir = useCallback((de: Mensaje["de"], t: string, voz?: boolean) => {
    setMensajes((m) => [...m, { id: idMsg.current++, de, texto: t, hora: horaActual(), voz }]);
  }, []);

  // Carga al montar y al cambiar de negocio (los datos viven solo en este navegador).
  useEffect(() => {
    const h = hoyEn(cfg.zonaHoraria);
    setHoy(h);
    setEstado(cargarEstado(cfg, h));
    setMensajes([
      {
        id: idMsg.current++,
        de: "libreta",
        hora: horaActual(),
        texto: `Hola, ${cfg.dueno} 👋 Soy Libreta, tu socio contable. Háblame o escríbeme lo que pasa en ${cfg.nombre} y lo anoto. Por ejemplo:\n${ejemplos(cfg)
          .slice(0, 3)
          .map((e) => `• ${e}`)
          .join("\n")}`,
      },
    ]);
    setDestacado(undefined);
    try {
      localStorage.setItem("libreta:negocio", cfg.slug);
    } catch {}
  }, [cfg]);

  useEffect(() => {
    try {
      const guardado = localStorage.getItem("libreta:negocio");
      if (guardado && negocioPorSlug(guardado)) setSlug(guardado);
    } catch {}
    setVozSoportada(crearReconocedor() !== null);
    fetch("/api/interpretar")
      .then((r) => r.json())
      .then((d) => setIaDisponible(!!d.disponible))
      .catch(() => setIaDisponible(false));
  }, []);

  // Pagos de prueba hechos en otra pestaña: la página de pago actualiza la libreta y deja un aviso.
  useEffect(() => {
    const alCambiar = (ev: StorageEvent) => {
      if (!hoy) return;
      if (ev.key === CLAVE_ESTADO(cfg.slug)) setEstado(cargarEstado(cfg, hoy));
      if (ev.key === CLAVE_AVISO(cfg.slug)) {
        const a = leerAviso(cfg.slug);
        if (a) {
          decir("libreta", a);
          setPestana("cobros");
        }
      }
    };
    window.addEventListener("storage", alCambiar);
    return () => window.removeEventListener("storage", alCambiar);
  }, [cfg, hoy, decir]);

  useEffect(() => {
    finChat.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [mensajes, pensando]);

  const actualizar = useCallback(
    (e: Estado) => {
      setEstado(e);
      guardarEstado(e);
    },
    [],
  );

  const enviar = useCallback(
    async (frase: string, voz = false) => {
      const t = frase.trim().slice(0, 500);
      if (!t || !estado || !hoy) return;
      decir("dueno", t, voz);
      setTexto("");
      setBorradorVoz("");
      let r = responder(estado, cfg, t, hoy);
      // Solo si las reglas no entienden y hay IA configurada en el servidor.
      if (r.interpretacion.tipo === "desconocido" && iaDisponible) {
        setPensando(true);
        try {
          const res = await fetch("/api/interpretar", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ negocio: cfg.slug, texto: t, hoy, clientes: estado.clientes.map((c) => ({ id: c.id, nombre: c.nombre })) }),
          });
          if (res.ok) {
            const d = await res.json();
            const i = validarInterpretacion(d.interpretacion, cfg, hoy);
            if (i && i.tipo !== "desconocido") r = responder(estado, cfg, t, hoy, { interpretacion: i });
          }
        } catch {
          /* sin conexión: queda la respuesta por reglas */
        } finally {
          setPensando(false);
        }
      }
      if (r.cambio) {
        actualizar(r.estado);
        setDestacado(r.destacado);
        if (r.interpretacion.tipo === "fiado" || r.interpretacion.tipo === "cobro") setPestana("cobros");
        else if (r.interpretacion.tipo !== "deshacer") setPestana("libreta");
      }
      if (r.interpretacion.tipo === "simulacion") setPestana("simulador");
      if (r.interpretacion.tipo === "consulta" && r.interpretacion.pregunta === "resumen") setPestana("resumen");
      decir("libreta", r.texto);
    },
    [estado, hoy, cfg, iaDisponible, decir, actualizar],
  );

  const microfono = () => {
    setAviso(null);
    if (escuchando) {
      reconocedor.current?.stop();
      return;
    }
    const rec = crearReconocedor();
    if (!rec) {
      setAviso("Tu navegador no permite dictar. Prueba con Chrome, Edge o Safari, o escribe el mensaje.");
      return;
    }
    reconocedor.current = rec;
    rec.lang = cfg.locale;
    rec.interimResults = true;
    rec.continuous = false;
    let final = "";
    rec.onresult = (ev) => {
      let t = "";
      for (let i = 0; i < ev.results.length; i++) t += ev.results[i][0].transcript;
      setBorradorVoz(t);
      if (ev.results[ev.results.length - 1].isFinal) final = t;
    };
    rec.onerror = (ev) => setAviso(ev.error === "not-allowed" ? "Permite el uso del micrófono para dictar." : "No te escuché bien. Prueba otra vez.");
    rec.onend = () => {
      setEscuchando(false);
      if (final) void enviar(final, true);
      else setBorradorVoz("");
    };
    setEscuchando(true);
    rec.start();
  };

  const reiniciar = () => {
    if (!hoy) return;
    const e = crearEstadoDemo(cfg, hoy);
    actualizar(e);
    setDestacado(undefined);
    decir("libreta", "Reinicié la demo con los datos de ejemplo.");
  };

  if (!estado || !hoy) {
    return <main className="grid min-h-dvh place-items-center text-tinta-suave">Abriendo la libreta…</main>;
  }

  return (
    <main className="mx-auto max-w-6xl px-4 pb-10 pt-6 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-widest text-margen">Fábrica · demo</p>
          <h1 className="text-3xl font-extrabold sm:text-4xl">Libreta</h1>
          <p className="max-w-xl text-tinta-suave">Tu socio contable por notas de voz: ventas, gastos, fiados y cobros, sin escribir números.</p>
        </div>
        <nav aria-label="Negocio de la demo" className="flex flex-wrap gap-2">
          {negocios.map((n) => (
            <button
              key={n.slug}
              onClick={() => setSlug(n.slug)}
              aria-pressed={n.slug === cfg.slug}
              className={`rounded-full border px-3 py-1.5 text-sm transition ${n.slug === cfg.slug ? "border-tinta bg-tinta text-hoja" : "border-renglon bg-white/60 hover:border-tinta"}`}
            >
              {BANDERA[n.pais]} {n.rubro}
            </button>
          ))}
        </nav>
      </header>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,400px)_1fr]">
        <Chat
          cfg={cfg}
          mensajes={mensajes}
          texto={texto}
          setTexto={setTexto}
          enviar={enviar}
          escuchando={escuchando}
          borradorVoz={borradorVoz}
          microfono={microfono}
          vozSoportada={vozSoportada}
          aviso={aviso}
          pensando={pensando}
          finChat={finChat}
          iaDisponible={iaDisponible}
        />
        <section aria-label="Libreta del negocio" className="min-w-0">
          <Cifras cfg={cfg} estado={estado} hoy={hoy} />
          <div role="tablist" aria-label="Secciones" className="mt-4 flex gap-1 overflow-x-auto border-b border-renglon">
            {(
              [
                ["libreta", "Libreta"],
                ["cobros", "Fiados y cobros"],
                ["resumen", "Resumen semanal"],
                ["simulador", "¿Y si…?"],
              ] as [Pestana, string][]
            ).map(([id, nombre]) => (
              <button
                key={id}
                role="tab"
                aria-selected={pestana === id}
                onClick={() => setPestana(id)}
                className={`whitespace-nowrap rounded-t-lg px-3 py-2 text-sm font-semibold ${pestana === id ? "border border-b-0 border-renglon bg-white text-tinta" : "text-tinta-suave hover:text-tinta"}`}
              >
                {nombre}
              </button>
            ))}
          </div>
          <div className="rounded-b-xl rounded-tr-xl border border-t-0 border-renglon bg-white p-4">
            {pestana === "libreta" && <VistaLibreta cfg={cfg} estado={estado} hoy={hoy} destacado={destacado} />}
            {pestana === "cobros" && <VistaCobros cfg={cfg} estado={estado} hoy={hoy} destacado={destacado} actualizar={actualizar} decir={decir} />}
            {pestana === "resumen" && <VistaResumen cfg={cfg} estado={estado} hoy={hoy} />}
            {pestana === "simulador" && <VistaSimulador cfg={cfg} estado={estado} hoy={hoy} />}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-tinta-suave">
            <p>Datos ficticios. Lo que anotes se guarda solo en este navegador. Los pagos son de prueba.</p>
            <button onClick={reiniciar} className="underline hover:text-tinta">
              Reiniciar demo
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}

// ── Chat ───────────────────────────────────────────────────────────────────

function Chat(p: {
  cfg: ConfigNegocio;
  mensajes: Mensaje[];
  texto: string;
  setTexto: (t: string) => void;
  enviar: (t: string, voz?: boolean) => void;
  escuchando: boolean;
  borradorVoz: string;
  microfono: () => void;
  vozSoportada: boolean;
  aviso: string | null;
  pensando: boolean;
  finChat: React.RefObject<HTMLDivElement | null>;
  iaDisponible: boolean;
}) {
  return (
    <section aria-label="Chat con Libreta" className="flex h-[min(78dvh,680px)] flex-col overflow-hidden rounded-[1.6rem] border-4 border-tinta bg-tinta shadow-xl">
      <div className="flex items-center gap-3 px-4 py-3 text-hoja">
        <div aria-hidden className="grid size-9 place-items-center rounded-full bg-hoja text-lg">
          📒
        </div>
        <div className="min-w-0">
          <p className="font-bold leading-tight">Libreta</p>
          <p className="truncate text-xs opacity-75">
            {p.cfg.nombre} · {p.iaDisponible ? "reglas + IA" : "modo sin conexión (reglas)"}
          </p>
        </div>
      </div>
      <div className="fondo-chat flex-1 space-y-2 overflow-y-auto px-3 py-4" aria-live="polite">
        {p.mensajes.map((m) => (
          <div key={m.id} className={`flex ${m.de === "dueno" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[85%] whitespace-pre-line rounded-2xl px-3 py-2 text-[0.93rem] leading-snug shadow-sm ${m.de === "dueno" ? "rounded-br-sm bg-burbuja" : "rounded-bl-sm bg-white"}`}>
              {m.voz && <span className="mb-1 block text-xs font-semibold text-margen">🎤 Nota de voz</span>}
              <Rico texto={m.texto} />
              <span className="ml-2 inline-block translate-y-1 text-[0.65rem] text-tinta-suave">{m.hora}</span>
            </div>
          </div>
        ))}
        {p.pensando && <p className="text-sm text-tinta-suave">Libreta está pensando…</p>}
        <div ref={p.finChat} />
      </div>
      {(p.escuchando || p.borradorVoz) && (
        <p className="bg-margen-claro px-4 py-2 text-sm text-margen" role="status">
          {p.borradorVoz ? `«${p.borradorVoz}»` : "Escuchando… habla con naturalidad."}
        </p>
      )}
      {p.aviso && (
        <p className="bg-margen-claro px-4 py-2 text-sm text-margen" role="alert">
          {p.aviso}
        </p>
      )}
      <form
        className="flex items-center gap-2 bg-hoja-oscura p-2"
        onSubmit={(e) => {
          e.preventDefault();
          p.enviar(p.texto);
        }}
      >
        <label htmlFor="mensaje" className="sr-only">
          Escribe lo que pasó en el negocio
        </label>
        <input
          id="mensaje"
          value={p.texto}
          onChange={(e) => p.setTexto(e.target.value)}
          maxLength={500}
          placeholder="Escribe o dicta…"
          autoComplete="off"
          className="min-w-0 flex-1 rounded-full border border-renglon bg-white px-4 py-2.5 text-[0.95rem] outline-none focus:border-azul"
        />
        {p.texto.trim() ? (
          <button type="submit" className="grid size-11 shrink-0 place-items-center rounded-full bg-caja text-white" aria-label="Enviar">
            ➤
          </button>
        ) : (
          <button
            type="button"
            onClick={p.microfono}
            aria-pressed={p.escuchando}
            aria-label={p.escuchando ? "Dejar de escuchar" : "Dictar una nota de voz"}
            title={p.vozSoportada ? "Dictar (el navegador transcribe el audio)" : "Tu navegador no permite dictar"}
            className={`grid size-11 shrink-0 place-items-center rounded-full text-lg text-white ${p.escuchando ? "escuchando bg-margen" : "bg-caja"} ${p.vozSoportada ? "" : "opacity-50"}`}
          >
            🎤
          </button>
        )}
      </form>
    </section>
  );
}

// ── Panel ──────────────────────────────────────────────────────────────────

function Cifras({ cfg, estado, hoy }: { cfg: ConfigNegocio; estado: Estado; hoy: string }) {
  const f = (n: number) => formatoDinero(cfg, n);
  const dia = caja(estado, cfg, hoy, hoy);
  const sem = caja(estado, cfg, semanaDe(hoy).desde, hoy);
  const deben = deudores(estado, hoy);
  const totalDeben = deben.reduce((a, d) => a + d.saldo, 0);
  const tarjetas = [
    { titulo: "Caja de hoy", valor: f(dia.neto), detalle: `${f(dia.ventas)} en ventas`, color: "text-caja" },
    { titulo: "Esta semana", valor: f(sem.neto), detalle: `gastos ${f(sem.gastos)}`, color: "text-azul" },
    { titulo: "Te deben", valor: f(totalDeben), detalle: `${deben.length} ${deben.length === 1 ? "persona" : "personas"}`, color: "text-margen" },
  ];
  return (
    <div className="grid grid-cols-3 gap-2 sm:gap-3">
      {tarjetas.map((t) => (
        <div key={t.titulo} className="rounded-xl border border-renglon bg-white px-3 py-3">
          <p className="text-xs text-tinta-suave sm:text-sm">{t.titulo}</p>
          <p className={`cifra text-xl font-bold sm:text-3xl ${t.color}`}>{t.valor}</p>
          <p className="truncate text-xs text-tinta-suave">{t.detalle}</p>
        </div>
      ))}
    </div>
  );
}

const ETIQUETA: Record<string, string> = { venta: "Venta", gasto: "Gasto", fiado: "Fiado", cobro: "Cobro" };
const COLOR: Record<string, string> = { venta: "text-caja", gasto: "text-margen", fiado: "text-tinta-suave", cobro: "text-caja" };

function VistaLibreta({ cfg, estado, hoy, destacado }: { cfg: ConfigNegocio; estado: Estado; hoy: string; destacado?: string }) {
  const f = (n: number) => formatoDinero(cfg, n);
  const ultimos = [...estado.movimientos].reverse().slice(0, 14);
  const { desde } = rangoDias(hoy, 7);
  const gastos = gastosPorCategoria(estado, cfg, desde, hoy);
  const max = Math.max(1, ...gastos.map((g) => g.total));
  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-[1fr_minmax(0,260px)]">
      <div>
        <h2 className="mb-2 font-bold">Últimas anotaciones</h2>
        <ol className="rayado overflow-hidden rounded-lg border border-renglon">
          {ultimos.map((m) => {
            const cliente = m.clienteId ? estado.clientes.find((c) => c.id === m.clienteId)?.nombre : undefined;
            return (
              <li key={m.id} className={`flex h-8 items-center gap-2 pl-10 pr-3 text-sm ${m.id === destacado ? "anotada" : ""}`}>
                <span className="w-10 shrink-0 text-xs text-tinta-suave">{fechaCorta(m.fecha)}</span>
                <span className={`w-14 shrink-0 text-xs font-semibold uppercase ${COLOR[m.tipo]}`}>{ETIQUETA[m.tipo]}</span>
                <span className="min-w-0 flex-1 truncate">{cliente ? `${cliente} · ` : ""}{m.concepto}</span>
                <span className={`cifra shrink-0 font-semibold ${m.tipo === "gasto" ? "text-margen" : ""}`}>
                  {m.tipo === "gasto" ? "−" : ""}
                  {f(m.importe)}
                </span>
              </li>
            );
          })}
          {!ultimos.length && <li className="h-8 pl-10 text-sm leading-8 text-tinta-suave">Todavía no hay nada anotado.</li>}
        </ol>
      </div>
      <div>
        <h2 className="mb-2 font-bold">Gastos de los últimos 7 días</h2>
        {gastos.length ? (
          <ul className="space-y-2">
            {gastos.map((g) => (
              <li key={g.id} className="text-sm">
                <div className="flex justify-between gap-2">
                  <span className="truncate">{g.nombre}</span>
                  <span className="cifra font-semibold">{f(g.total)}</span>
                </div>
                <div className="mt-1 h-2 rounded-full bg-hoja-oscura">
                  <div className="h-2 rounded-full bg-margen" style={{ width: `${(g.total / max) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-tinta-suave">Sin gastos esta semana.</p>
        )}
      </div>
    </div>
  );
}

function VistaCobros(p: { cfg: ConfigNegocio; estado: Estado; hoy: string; destacado?: string; actualizar: (e: Estado) => void; decir: (de: Mensaje["de"], t: string) => void }) {
  const { cfg, estado, hoy } = p;
  const f = (n: number) => formatoDinero(cfg, n);
  const [copiado, setCopiado] = useState<string | null>(null);
  const origen = typeof window !== "undefined" ? window.location.origin : "";
  const recordatorios = useMemo(() => recordatoriosDeHoy(estado, cfg, hoy, origen), [estado, cfg, hoy, origen]);
  const proximos = proximosVencimientos(estado, hoy);
  const deben = deudores(estado, hoy);
  const fiadoDestacado = estado.fiados.find((x) => x.movimientoId === p.destacado)?.id;

  const copiar = async (id: string, t: string) => {
    try {
      await navigator.clipboard.writeText(t);
      setCopiado(id);
      setTimeout(() => setCopiado(null), 1800);
    } catch {
      setCopiado(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-bold">Recordatorios para hoy</h2>
        <p className="mb-3 text-sm text-tinta-suave">
          Uno por persona, en la fecha que acordaron. Libreta no envía nada sola: revisa cada mensaje, cópialo y envíalo tú desde tu WhatsApp.
        </p>
        {recordatorios.length ? (
          <ul className="grid gap-3 xl:grid-cols-2">
            {recordatorios.map((r) => (
              <li key={r.cliente.id} className="rounded-xl border border-renglon bg-hoja p-3">
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <p className="font-semibold">{r.cliente.nombre}</p>
                  <p className="cifra text-lg font-bold text-margen">{f(r.total)}</p>
                </div>
                <p className="mb-2 text-xs text-tinta-suave">{r.diasVencido === 0 ? "Vence hoy" : `Vencido hace ${r.diasVencido} ${r.diasVencido === 1 ? "día" : "días"}`} · {r.enlace?.nombreMetodo}</p>
                <div className="whitespace-pre-line rounded-lg rounded-tl-sm bg-burbuja p-2 text-sm">
                  <Rico texto={r.mensaje} />
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button onClick={() => copiar(r.cliente.id, r.mensaje)} className="rounded-full border border-tinta px-3 py-1 text-sm">
                    {copiado === r.cliente.id ? "Copiado ✓" : "Copiar mensaje"}
                  </button>
                  <button
                    onClick={() => {
                      p.actualizar(marcarEnviado(estado, cfg, r.cliente.id, hoy));
                      p.decir("libreta", `Listo, anoté que le enviaste el recordatorio a *${r.cliente.nombre}*. No vuelvo a proponértelo hasta dentro de ${cfg.recordatorios.diasEntreRecordatorios} días.`);
                    }}
                    className="rounded-full bg-tinta px-3 py-1 text-sm text-hoja"
                  >
                    Ya lo envié
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-tinta-suave">Hoy no toca recordar a nadie. 🎉</p>
        )}
        {proximos.length > 0 && <p className="mt-3 text-sm text-tinta-suave">Próximos días: {proximos.map((d) => `${d.cliente.nombre} (${fechaLarga(d.vence!)})`).join(", ")}.</p>}
      </div>

      <div>
        <h2 className="mb-2 font-bold">Libreta de fiados</h2>
        {deben.length ? (
          <ul className="divide-y divide-renglon rounded-lg border border-renglon">
            {deben.map((d) => (
              <li key={d.cliente.id} className="px-3 py-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold">{d.cliente.nombre}</span>
                  <span className="cifra font-bold text-margen">{f(d.saldo)}</span>
                </div>
                <ul className="mt-1 space-y-0.5 text-sm text-tinta-suave">
                  {d.fiados.map((x) => (
                    <li key={x.id} className={`flex justify-between gap-2 rounded px-1 ${x.id === fiadoDestacado ? "anotada" : ""}`}>
                      <span className="truncate">
                        {fechaCorta(x.fecha)} · {x.concepto}
                        {x.pagado > 0 ? ` (pagó ${f(x.pagado)})` : ""}
                      </span>
                      <span className={`shrink-0 ${x.vence && x.vence <= hoy ? "font-semibold text-margen" : ""}`}>{x.vence ? `paga el ${fechaCorta(x.vence)}` : "sin fecha"} · {f(saldoFiado(x))}</span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-tinta-suave">Nadie te debe nada.</p>
        )}
      </div>
    </div>
  );
}

function VistaResumen({ cfg, estado, hoy }: { cfg: ConfigNegocio; estado: Estado; hoy: string }) {
  const r = resumenSemanal(estado, cfg, hoy);
  const [hablando, setHablando] = useState(false);
  const [sinAudio, setSinAudio] = useState(false);
  useEffect(() => () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);
  return (
    <div className="max-w-xl">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <button
          onClick={() => {
            if (hablando) {
              window.speechSynthesis.cancel();
              setHablando(false);
              return;
            }
            const ok = hablar(r.audio, cfg.locale);
            setSinAudio(!ok);
            setHablando(ok);
            if (ok) {
              const fin = setInterval(() => {
                if (!window.speechSynthesis.speaking) {
                  setHablando(false);
                  clearInterval(fin);
                }
              }, 500);
            }
          }}
          className="rounded-full bg-tinta px-4 py-2 font-semibold text-hoja"
        >
          {hablando ? "⏹ Detener" : "🔊 Escuchar resumen"}
        </button>
        <p className="text-sm text-tinta-suave">
          Del {fechaLarga(r.desde)} al {fechaLarga(r.hasta)}
        </p>
      </div>
      {sinAudio && <p className="mb-2 text-sm text-margen">Tu navegador no puede leer en voz alta; aquí tienes el texto.</p>}
      <div className="whitespace-pre-line rounded-xl rounded-tl-sm bg-burbuja p-4 leading-relaxed shadow-sm">
        <Rico texto={r.texto} />
      </div>
    </div>
  );
}

function VistaSimulador({ cfg, estado, hoy }: { cfg: ConfigNegocio; estado: Estado; hoy: string }) {
  const [productoId, setProductoId] = useState(cfg.productos[0].id);
  const [cambio, setCambio] = useState(10);
  const [elasticidad, setElasticidad] = useState(cfg.elasticidadPrecio);
  useEffect(() => {
    setProductoId(cfg.productos[0].id);
    setElasticidad(cfg.elasticidadPrecio);
  }, [cfg]);
  const valido = cfg.productos.some((p) => p.id === productoId) ? productoId : cfg.productos[0].id;
  const s = simular(estado, cfg, hoy, valido, cambio, elasticidad);
  const f = (n: number) => formatoDinero(cfg, n);
  const filas: [string, string, string][] = [
    ["Precio", f(s.precio), f(s.precioNuevo)],
    ["Unidades (4 semanas)", String(s.unidades), String(s.unidadesNuevas)],
    ["Ingresos", f(s.ingreso), f(s.ingresoNuevo)],
    ["Margen (sin impuestos)", f(s.margen), f(s.margenNuevo)],
  ];
  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,260px)_1fr]">
      <div className="space-y-4">
        <label className="block text-sm font-semibold">
          Producto
          <select value={valido} onChange={(e) => setProductoId(e.target.value)} className="mt-1 block w-full rounded-lg border border-renglon bg-white px-2 py-2 font-normal">
            {cfg.productos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre} · {f(p.precio)}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-semibold">
          Cambio de precio: <span className="cifra">{cambio > 0 ? "+" : ""}{cambio} %</span>
          <input type="range" min={-30} max={50} step={5} value={cambio} onChange={(e) => setCambio(Number(e.target.value))} className="mt-2 block w-full accent-azul" />
        </label>
        <label className="block text-sm font-semibold">
          Cuánto reaccionan tus clientes: <span className="cifra">{String(elasticidad).replace(".", ",")}</span>
          <input type="range" min={-2} max={0} step={0.1} value={elasticidad} onChange={(e) => setElasticidad(Number(e.target.value))} className="mt-2 block w-full accent-margen" />
          <span className="mt-1 block text-xs font-normal text-tinta-suave">
            Es una suposición: con {String(elasticidad).replace(".", ",")}, si subes un 10 % vendes un {String(Math.abs(Math.round(elasticidad * 100) / 10)).replace(".", ",")} % menos.
          </span>
        </label>
      </div>
      <div>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-tinta-suave">
              <th className="py-1 font-normal" />
              <th className="py-1 font-normal">Ahora</th>
              <th className="py-1 font-normal">Con el cambio</th>
            </tr>
          </thead>
          <tbody>
            {filas.map(([n, a, b]) => (
              <tr key={n} className="border-t border-renglon">
                <th scope="row" className="py-1.5 text-left font-semibold">
                  {n}
                </th>
                <td className="cifra py-1.5">{a}</td>
                <td className="cifra py-1.5 font-semibold">{b}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-4 whitespace-pre-line rounded-xl bg-azul-claro p-3 text-sm leading-relaxed">
          <Rico texto={s.texto} />
        </div>
      </div>
    </div>
  );
}
