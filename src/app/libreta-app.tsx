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
import { DURACION_PRESENTACION, NEGOCIO_PRESENTACION, PASOS, pagoDePresentacion } from "@/libreta/presentacion";
import { fechaCorta, fechaLarga } from "@/libreta/texto/fechas";
import type { Estado } from "@/libreta/tipos";
import Onda from "./onda";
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
  // Energía de la onda de voz (0 a 1): sube con cada palabra que llega del dictado.
  const energia = useRef(0);
  // Modo presentación: paso actual del guion de 60 s (null si no está en marcha).
  const [presentacion, setPresentacion] = useState<{ paso: number; fin: boolean } | null>(null);
  const corrida = useRef(0);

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

  // El guion corre en segundo plano: lee siempre la versión más reciente de estas funciones y datos.
  const ultimo = useRef({ enviar, estado, hoy, cfg, actualizar, decir });
  useEffect(() => {
    ultimo.current = { enviar, estado, hoy, cfg, actualizar, decir };
  });

  const detenerPresentacion = useCallback(() => {
    corrida.current++;
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    setEscuchando(false);
    setBorradorVoz("");
  }, []);

  const iniciarPresentacion = async () => {
    detenerPresentacion();
    const id = corrida.current;
    const sigue = () => corrida.current === id;
    const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));
    setAviso(null);
    setSlug(NEGOCIO_PRESENTACION);
    await esperar(150);
    if (!sigue()) return;
    const u = ultimo.current;
    if (!u.hoy) return;
    // Datos de ejemplo limpios para que el guion salga siempre igual.
    u.actualizar(crearEstadoDemo(u.cfg, u.hoy));
    setMensajes([{ id: idMsg.current++, de: "libreta", hora: horaActual(), texto: `Hola, ${u.cfg.dueno}. Cuéntame lo que pasa en ${u.cfg.nombre} y lo anoto.` }]);
    setDestacado(undefined);
    const inicio = performance.now();
    for (let i = 0; i < PASOS.length; i++) {
      const paso = PASOS[i];
      const falta = inicio + paso.segundo * 1000 - performance.now();
      if (falta > 0) await esperar(falta);
      if (!sigue()) return;
      window.speechSynthesis?.cancel();
      setPresentacion({ paso: i, fin: false });
      const a = paso.accion;
      if (a.tipo === "seccion") setPestana(a.seccion);
      if (a.tipo === "dictar") {
        // Dictado simulado: la onda se mueve y la frase aparece palabra a palabra, como con el micrófono.
        setEscuchando(true);
        await esperar(700);
        const palabras = a.frase.split(" ");
        for (let k = 1; k <= palabras.length; k++) {
          if (!sigue()) return;
          energia.current = 1;
          setBorradorVoz(palabras.slice(0, k).join(" "));
          await esperar(260);
        }
        await esperar(500);
        if (!sigue()) return;
        setEscuchando(false);
        await ultimo.current.enviar(a.frase, true);
      }
      if (a.tipo === "pago") {
        const v = ultimo.current;
        const r = v.estado && v.hoy ? pagoDePresentacion(v.estado, v.cfg, a.clienteId, v.hoy) : null;
        if (r) {
          v.actualizar(r.estado);
          v.decir("libreta", r.aviso);
        }
        setPestana("cobros");
      }
      if (a.tipo === "escuchar") {
        const v = ultimo.current;
        setPestana("resumen");
        if (v.estado && v.hoy) hablar(resumenSemanal(v.estado, v.cfg, v.hoy).audio, v.cfg.locale);
      }
    }
    await esperar(Math.max(0, inicio + DURACION_PRESENTACION * 1000 - performance.now()));
    if (sigue()) setPresentacion({ paso: PASOS.length - 1, fin: true });
  };

  const reiniciarPresentacion = () => {
    detenerPresentacion();
    setPresentacion(null);
    const v = ultimo.current;
    if (!v.hoy) return;
    v.actualizar(crearEstadoDemo(v.cfg, v.hoy));
    setDestacado(undefined);
    setPestana("libreta");
    setMensajes([{ id: idMsg.current++, de: "libreta", hora: horaActual(), texto: "Reinicié la demo con los datos de ejemplo." }]);
  };

  useEffect(() => () => {
    corrida.current++;
  }, []);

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
      energia.current = 1;
      let t = "";
      for (let i = 0; i < ev.results.length; i++) t += ev.results[i][0].transcript;
      setBorradorVoz(t);
      if (ev.results[ev.results.length - 1].isFinal) final = t;
    };
    rec.onerror = (ev) => setAviso(ev.error === "not-allowed" ? "Permite el uso del micrófono para dictar." : "No te escuché bien. Prueba otra vez.");
    (rec as unknown as { onsoundstart: (() => void) | null }).onsoundstart = () => {
      energia.current = 0.7;
    };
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
    return <main className="mano grid min-h-dvh place-items-center text-2xl text-tinta-suave">Abriendo la libreta…</main>;
  }

  return (
    <main className={`relative max-w-[88rem] pb-12 ${presentacion ? "pt-36 sm:pt-28" : "pt-5"} pl-[calc(var(--margen-x)+1rem)] pr-4 sm:pr-8`}>
      {/* La fecha de hoy, apuntada en el margen como en cualquier libreta de mostrador. */}
      <p aria-hidden className="mano absolute left-1 top-7 w-[calc(var(--margen-x)-0.5rem)] -rotate-6 text-center text-sm leading-tight text-margen sm:text-base">
        {fechaCorta(hoy)}
      </p>
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div>
          <h1 className="mano text-5xl font-bold leading-none sm:text-6xl">Libreta</h1>
          <p className="mt-2 max-w-md leading-snug text-tinta-suave">
            Dicta lo que vendiste, gastaste o fiaste. Libreta lo anota, lleva la caja y te recuerda quién te debe.
          </p>
        </div>
        <div className="flex flex-col items-start gap-3 sm:items-end">
        <button
          onClick={() => void iniciarPresentacion()}
          className="trazo border-2 border-margen px-4 py-1.5 font-semibold text-margen hover:bg-margen hover:text-hoja"
        >
          Modo presentación (60 s)
        </button>
        <nav aria-label="Negocio de la demo" className="flex flex-wrap gap-2">
          {negocios.map((n) => (
            <button
              key={n.slug}
              onClick={() => setSlug(n.slug)}
              aria-pressed={n.slug === cfg.slug}
              className={`trazo mano border-2 px-3 py-1 text-lg leading-tight ${n.slug === cfg.slug ? "border-tinta bg-tinta text-hoja" : "border-transparent hover:border-tinta-suave"}`}
            >
              <span aria-hidden>{BANDERA[n.pais]}</span> {n.rubro}
            </button>
          ))}
        </nav>
        </div>
      </header>

      <Cifras cfg={cfg} estado={estado} hoy={hoy} />

      <div className="mt-8 grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,380px)_1fr]">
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
          energia={energia}
        />
        <section aria-label="Libreta del negocio" className="min-w-0">
          <div role="tablist" aria-label="Secciones" className="flex gap-5 overflow-x-auto pb-1">
            {(
              [
                ["libreta", "Anotaciones"],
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
                className={`pestana mano whitespace-nowrap py-1 text-xl ${pestana === id ? "font-bold text-tinta" : "text-tinta-suave hover:text-tinta"}`}
              >
                {nombre}
              </button>
            ))}
          </div>
          <div className="mt-4">
            {pestana === "libreta" && <VistaLibreta cfg={cfg} estado={estado} hoy={hoy} destacado={destacado} />}
            {pestana === "cobros" && <VistaCobros cfg={cfg} estado={estado} hoy={hoy} destacado={destacado} actualizar={actualizar} decir={decir} />}
            {pestana === "resumen" && <VistaResumen cfg={cfg} estado={estado} hoy={hoy} />}
            {pestana === "simulador" && <VistaSimulador cfg={cfg} estado={estado} hoy={hoy} />}
          </div>
          <div className="mt-8 flex flex-wrap items-center justify-between gap-2 text-sm text-tinta-suave">
            <p>Datos ficticios. Lo que anotes se guarda solo en este navegador. Los pagos son de prueba.</p>
            <button onClick={reiniciar} className="underline decoration-margen underline-offset-4 hover:text-tinta">
              Reiniciar demo
            </button>
          </div>
        </section>
      </div>
      {presentacion && (
        <Presentacion
          paso={presentacion.paso}
          fin={presentacion.fin}
          detener={() => {
            detenerPresentacion();
            setPresentacion(null);
          }}
          reiniciar={reiniciarPresentacion}
        />
      )}
    </main>
  );
}

// ── Modo presentación ──────────────────────────────────────────────────────

function Presentacion(p: { paso: number; fin: boolean; detener: () => void; reiniciar: () => void }) {
  const paso = PASOS[p.paso];
  return (
    <aside
      aria-label="Modo presentación"
      className="fixed inset-x-3 top-3 z-20 mx-auto max-w-3xl rounded-2xl bg-tinta px-5 pb-4 pt-3 text-hoja"
    >
      <ol aria-label={`Paso ${p.paso + 1} de ${PASOS.length}`} className="mb-2 flex gap-1">
        {PASOS.map((x, i) => (
          <li key={x.segundo} className={`h-1 flex-1 rounded-full ${i <= p.paso ? "bg-margen" : "bg-hoja/25"}`} />
        ))}
      </ol>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="mano min-w-0 flex-1 text-xl leading-snug sm:text-2xl" aria-live="polite">
          {paso.rotulo}
        </p>
        <div className="flex shrink-0 gap-2">
          {!p.fin && (
            <button onClick={p.detener} className="trazo border-2 border-hoja/60 px-3 py-1 text-sm font-semibold">
              Detener
            </button>
          )}
          <button onClick={p.reiniciar} className="trazo border-2 border-hoja bg-hoja px-3 py-1 text-sm font-semibold text-tinta">
            Reiniciar
          </button>
        </div>
      </div>
    </aside>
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
  energia: React.RefObject<number>;
}) {
  return (
    <section aria-label="Chat con Libreta" className="fondo-chat flex h-[min(76dvh,640px)] flex-col overflow-hidden rounded-[1.75rem] text-hoja lg:sticky lg:top-4">
      <div className="flex items-center gap-3 px-5 pb-3 pt-4">
        <p className="mano text-2xl font-bold leading-none">Libreta</p>
        <p className="min-w-0 truncate text-sm text-hoja/70">
          {p.cfg.nombre}, {p.iaDisponible ? "reglas e IA" : "sin conexión (reglas)"}
        </p>
      </div>
      <div className="flex-1 space-y-2 overflow-y-auto px-3 py-3" aria-live="polite">
        {p.mensajes.map((m) => (
          <div key={m.id} className={`flex ${m.de === "dueno" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[86%] whitespace-pre-line rounded-2xl px-3 py-2 text-[0.95rem] leading-snug text-tinta ${m.de === "dueno" ? "rounded-br-md bg-burbuja" : "rounded-bl-md bg-hoja"}`}>
              {m.voz && <span className="mano mb-0.5 block text-sm font-bold text-margen">Nota de voz</span>}
              <Rico texto={m.texto} />
              <span className="ml-2 inline-block translate-y-1 text-[0.7rem] text-tinta-suave">{m.hora}</span>
            </div>
          </div>
        ))}
        {p.pensando && <p className="mano px-2 text-hoja/80">Libreta está pensando…</p>}
        <div ref={p.finChat} />
      </div>
      {p.aviso && (
        <p className="mx-3 mb-2 rounded-xl bg-margen-claro px-3 py-2 text-sm text-margen" role="alert">
          {p.aviso}
        </p>
      )}
      <form
        className="flex items-center gap-2 border-t border-hoja/15 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          p.enviar(p.texto);
        }}
      >
        {p.escuchando || p.borradorVoz ? (
          <div className="min-w-0 flex-1 rounded-2xl bg-hoja px-3 py-1.5 text-tinta" role="status">
            <Onda energia={p.energia} etiqueta="Onda de tu voz mientras dictas" />
            <p className="mano truncate text-base leading-tight">{p.borradorVoz ? `«${p.borradorVoz}»` : "Te escucho, habla con naturalidad…"}</p>
          </div>
        ) : (
          <>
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
              className="min-w-0 flex-1 rounded-full bg-hoja px-4 py-3 text-[0.95rem] text-tinta outline-none placeholder:text-tinta-suave"
            />
          </>
        )}
        {p.texto.trim() && !p.escuchando ? (
          <button type="submit" className="grid size-12 shrink-0 place-items-center rounded-full bg-caja text-xl text-white" aria-label="Enviar">
            <span aria-hidden>➤</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={p.microfono}
            aria-pressed={p.escuchando}
            aria-label={p.escuchando ? "Dejar de escuchar" : "Dictar una nota de voz"}
            title={p.vozSoportada ? "Dictar (el navegador transcribe el audio)" : "Tu navegador no permite dictar"}
            className={`grid size-12 shrink-0 place-items-center rounded-full bg-margen text-white ${p.vozSoportada ? "" : "opacity-50"}`}
          >
            {p.escuchando ? (
              <span aria-hidden className="block size-4 rounded-sm bg-white" />
            ) : (
              <svg aria-hidden viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
                <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
              </svg>
            )}
          </button>
        )}
      </form>
    </section>
  );
}

// ── Panel ──────────────────────────────────────────────────────────────────

/** Círculo de lápiz rojo alrededor de lo que se debe. */
function CirculoRojo() {
  return (
    <svg aria-hidden viewBox="0 0 100 40" preserveAspectRatio="none">
      <path
        className="trazar"
        pathLength={1}
        d="M30 5 C55 1 92 6 96 20 C99 33 65 39 42 37 C16 35 2 29 4 18 C6 9 22 4 44 3"
        fill="none"
        stroke="var(--color-margen)"
        strokeWidth="2.2"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function Cifras({ cfg, estado, hoy }: { cfg: ConfigNegocio; estado: Estado; hoy: string }) {
  const f = (n: number) => formatoDinero(cfg, n);
  const dia = caja(estado, cfg, hoy, hoy);
  const sem = caja(estado, cfg, semanaDe(hoy).desde, hoy);
  const deben = deudores(estado, hoy);
  const totalDeben = deben.reduce((a, d) => a + d.saldo, 0);
  return (
    <dl className="mt-7 flex flex-wrap items-end gap-x-12 gap-y-5">
      <div>
        <dt className="text-sm text-tinta-suave">Caja de hoy</dt>
        <dd className="cifra subrayado-doble text-4xl leading-tight text-caja sm:text-5xl">{f(dia.neto)}</dd>
        <dd className="text-sm text-tinta-suave">{f(dia.ventas)} en ventas</dd>
      </div>
      <div>
        <dt className="text-sm text-tinta-suave">Esta semana</dt>
        <dd className="cifra text-3xl leading-tight sm:text-4xl">{f(sem.neto)}</dd>
        <dd className="text-sm text-tinta-suave">gastos {f(sem.gastos)}</dd>
      </div>
      <div>
        <dt className="text-sm text-tinta-suave">Te deben</dt>
        <dd className="cifra text-3xl leading-tight text-margen sm:text-4xl">
          <span key={totalDeben} className="rodeado">
            <CirculoRojo />
            {f(totalDeben)}
          </span>
        </dd>
        <dd className="text-sm text-tinta-suave">
          {deben.length} {deben.length === 1 ? "persona" : "personas"}
        </dd>
      </div>
    </dl>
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
        <h2 className="sr-only">Últimas anotaciones</h2>
        <ol>
          {ultimos.map((m) => {
            const cliente = m.clienteId ? estado.clientes.find((c) => c.id === m.clienteId)?.nombre : undefined;
            return (
              <li key={m.id} className={`fila mano flex items-center gap-3 px-1 text-lg leading-tight ${m.id === destacado ? "anotada" : ""}`}>
                <span className="w-12 shrink-0 text-base text-tinta-suave">{fechaCorta(m.fecha)}</span>
                <span className={`w-14 shrink-0 text-base ${COLOR[m.tipo]}`}>{ETIQUETA[m.tipo]}</span>
                <span className="min-w-0 flex-1 truncate">{cliente ? `${cliente}: ` : ""}{m.concepto}</span>
                <span className={`cifra shrink-0 text-xl ${m.tipo === "gasto" ? "text-margen" : ""}`}>
                  {m.tipo === "gasto" ? "−" : ""}
                  {f(m.importe)}
                </span>
              </li>
            );
          })}
          {!ultimos.length && <li className="fila mano flex items-center px-1 text-lg text-tinta-suave">Todavía no hay nada anotado. Dicta tu primera venta.</li>}
        </ol>
      </div>
      <div>
        <h2 className="mano mb-3 text-xl font-bold">Gastos de los últimos 7 días</h2>
        {gastos.length ? (
          <ul className="space-y-2">
            {gastos.map((g) => (
              <li key={g.id} className="text-sm">
                <div className="flex justify-between gap-2">
                  <span className="truncate">{g.nombre}</span>
                  <span className="cifra font-semibold">{f(g.total)}</span>
                </div>
                <div className="mt-1 h-2.5">
                  <div className="trazo h-2.5 bg-margen/80" style={{ width: `${(g.total / max) * 100}%` }} />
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
        <h2 className="mano text-2xl font-bold">Recordatorios para hoy</h2>
        <p className="mb-3 text-sm text-tinta-suave">
          Uno por persona, en la fecha que acordaron. Libreta no envía nada sola: revisa cada mensaje, cópialo y envíalo tú desde tu WhatsApp.
        </p>
        {recordatorios.length ? (
          <ul className="grid gap-3 xl:grid-cols-2">
            {recordatorios.map((r) => (
              <li key={r.cliente.id} className="border-l-4 border-margen py-1 pl-4">
                <div className="mb-2 flex items-baseline justify-between gap-2">
                  <p className="mano text-xl font-bold">{r.cliente.nombre}</p>
                  <p className="cifra text-2xl text-margen">{f(r.total)}</p>
                </div>
                <p className="mb-2 text-xs text-tinta-suave">{r.diasVencido === 0 ? "Vence hoy" : `Vencido hace ${r.diasVencido} ${r.diasVencido === 1 ? "día" : "días"}`} · {r.enlace?.nombreMetodo}</p>
                <div className="whitespace-pre-line rounded-2xl rounded-tl-md bg-burbuja p-3 text-sm leading-snug">
                  <Rico texto={r.mensaje} />
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button onClick={() => copiar(r.cliente.id, r.mensaje)} className="trazo border-2 border-tinta px-3 py-1 text-sm font-semibold">
                    {copiado === r.cliente.id ? "Copiado ✓" : "Copiar mensaje"}
                  </button>
                  <button
                    onClick={() => {
                      p.actualizar(marcarEnviado(estado, cfg, r.cliente.id, hoy));
                      p.decir("libreta", `Listo, anoté que le enviaste el recordatorio a *${r.cliente.nombre}*. No vuelvo a proponértelo hasta dentro de ${cfg.recordatorios.diasEntreRecordatorios} días.`);
                    }}
                    className="trazo border-2 border-tinta bg-tinta px-3 py-1 text-sm font-semibold text-hoja"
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
        <h2 className="mano mb-1 text-2xl font-bold">Libreta de fiados</h2>
        {deben.length ? (
          <ul>
            {deben.map((d) => (
              <li key={d.cliente.id} className="py-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="mano text-xl font-bold">{d.cliente.nombre}</span>
                  <span className="cifra text-2xl text-margen">{f(d.saldo)}</span>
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
          className="trazo border-2 border-tinta bg-tinta px-4 py-2 font-semibold text-hoja"
        >
          {hablando ? "Detener" : "Escuchar resumen"}
        </button>
        <p className="text-sm text-tinta-suave">
          Del {fechaLarga(r.desde)} al {fechaLarga(r.hasta)}
        </p>
      </div>
      {sinAudio && <p className="mb-2 text-sm text-margen">Tu navegador no puede leer en voz alta; aquí tienes el texto.</p>}
      <div className="whitespace-pre-line border-l-4 border-azul bg-hoja/80 py-2 pl-4 pr-2 leading-relaxed">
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
          <select value={valido} onChange={(e) => setProductoId(e.target.value)} className="mt-1 block w-full rounded-lg border-2 border-tinta/40 bg-hoja px-2 py-2 font-normal">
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
                <td className="cifra py-1.5 text-lg font-normal">{a}</td>
                <td className="cifra py-1.5 text-lg">{b}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-4 whitespace-pre-line border-l-4 border-azul bg-hoja/80 py-2 pl-4 pr-2 text-sm leading-relaxed">
          <Rico texto={s.texto} />
        </div>
      </div>
    </div>
  );
}
