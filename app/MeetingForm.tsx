"use client";

import { useEffect, useRef, useState } from "react";
import {
  MAX_TRANSCRIPT_CODE_POINTS,
  countCodePoints,
  errorResponseSchema,
  isUsableMeetingSummary,
  meetingSummarySchema,
  type MeetingSummary,
} from "@/lib/meeting";
import MeetingResult, { type MeetingViewState } from "./MeetingResult";
import styles from "./meeting.module.css";

const numberFormat = new Intl.NumberFormat("ru-RU");
const CLIENT_TIMEOUT_MS = 55_000;
const DEMO_RESULT = {
  summary: "Команда договорилась выпустить первую версию в пятницу.",
  tasks: [
    { action: "Подготовить макет", assignee: "Аня", deadline: null },
    { action: "Проверить форму", assignee: "Борис", deadline: null },
  ],
} satisfies MeetingSummary;

export default function MeetingForm() {
  const [text, setText] = useState("");
  const [state, setState] = useState<MeetingViewState>({ kind: "idle" });
  const [demoMode, setDemoMode] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const attemptRef = useRef(0);

  const count = countCodePoints(text, MAX_TRANSCRIPT_CODE_POINTS + 1);
  const isTooLong = count > MAX_TRANSCRIPT_CODE_POINTS;
  const retryUntil = state.kind === "error" ? state.retryUntil : undefined;
  const retrySeconds = retryUntil
    ? Math.max(0, Math.ceil((retryUntil - now) / 1_000))
    : 0;

  useEffect(() => {
    setDemoMode(new URLSearchParams(window.location.search).get("demo") === "1");
  }, []);

  useEffect(() => {
    if (!retryUntil) return;
    const timer = window.setInterval(() => {
      const currentTime = Date.now();
      setNow(currentTime);
      if (currentTime >= retryUntil) window.clearInterval(timer);
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [retryUntil]);

  useEffect(() => {
    const clearPageState = () => {
      attemptRef.current += 1;
      controllerRef.current?.abort();
      controllerRef.current = null;
      setText("");
      setState({ kind: "idle" });
      setNow(Date.now());
    };

    window.addEventListener("pagehide", clearPageState);
    window.addEventListener("pageshow", clearPageState);
    return () => {
      window.removeEventListener("pagehide", clearPageState);
      window.removeEventListener("pageshow", clearPageState);
      attemptRef.current += 1;
      controllerRef.current?.abort();
    };
  }, []);

  async function handleSubmit() {
    if (state.kind === "loading") return;
    if (state.kind === "error" && retryUntil && retrySeconds > 0) return;

    if (text.trim().length === 0) {
      setState({ kind: "idle", validation: "empty" });
      textareaRef.current?.focus();
      return;
    }

    if (isTooLong) {
      setState({ kind: "idle" });
      return;
    }

    if (demoMode) {
      setState({ kind: "success", result: DEMO_RESULT });
      return;
    }

    const attempt = attemptRef.current + 1;
    attemptRef.current = attempt;
    const controller = new AbortController();
    controllerRef.current = controller;
    setState({ kind: "loading" });
    const timeout = window.setTimeout(
      () => controller.abort(),
      CLIENT_TIMEOUT_MS,
    );

    try {
      const response = await fetch("/api/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ text }),
        cache: "no-store",
        signal: controller.signal,
      });
      const body: unknown = await response.json().catch(() => null);
      if (attemptRef.current !== attempt) return;

      if (response.ok) {
        const parsed = meetingSummarySchema.safeParse(body);
        if (parsed.success && isUsableMeetingSummary(parsed.data)) {
          setState({ kind: "success", result: parsed.data });
          return;
        }
        setState({
          kind: "error",
          message: "Сервер вернул неполный итог. Попробуйте ещё раз.",
        });
        return;
      }

      const parsedError = errorResponseSchema.safeParse(body);
      const message = parsedError.success
        ? parsedError.data.error.message
        : "Не удалось обработать встречу. Попробуйте ещё раз.";
      if (response.status === 429) {
        const header = Number(response.headers.get("retry-after"));
        const seconds =
          Number.isInteger(header) && header > 0 ? header : 1;
        setNow(Date.now());
        setState({
          kind: "error",
          message,
          retryUntil: Date.now() + seconds * 1_000,
        });
      } else {
        setState({ kind: "error", message });
      }
    } catch {
      if (attemptRef.current !== attempt) return;
      setState({
        kind: "error",
        message:
          "Проверьте подключение к интернету и попробуйте повторить обработку.",
      });
    } finally {
      window.clearTimeout(timeout);
      if (attemptRef.current === attempt) controllerRef.current = null;
    }
  }

  function handleModeChange(nextDemoMode: boolean) {
    if (state.kind === "loading" || demoMode === nextDemoMode) return;

    setDemoMode(nextDemoMode);
    setState({ kind: "idle" });

    const url = new URL(window.location.href);
    if (nextDemoMode) {
      url.searchParams.set("demo", "1");
    } else {
      url.searchParams.delete("demo");
    }
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }

  function handleTextChange(nextText: string) {
    setText(nextText);
    if (
      state.kind === "error" &&
      state.retryUntil !== undefined &&
      state.retryUntil > Date.now()
    ) {
      setState({ ...state });
    } else {
      setState({ kind: "idle" });
    }
  }

  const validationMessage =
    state.kind === "idle" && state.validation === "empty"
      ? "Добавьте текст встречи, чтобы продолжить."
      : isTooLong
        ? "Сократите текст до 50 000 символов. Вся расшифровка сохранена в поле."
        : undefined;
  const statusText = state.kind === "loading" ? "Обрабатываем встречу" : undefined;

  return (
    <>
      <form
        className={styles.formPanel}
        onSubmit={(event) => {
          event.preventDefault();
          void handleSubmit();
        }}
        aria-describedby="privacy-note"
      >
        <div className={styles.panelHeading}>
          <div>
            <p className={styles.panelKicker}>ВАША ВСТРЕЧА</p>
            <h2 className={styles.panelTitle} id="transcript-heading">
              Расшифровка
            </h2>
          </div>
          <span className={styles.panelIndex} aria-hidden="true">
            01
          </span>
        </div>

        <div className={`${styles.modeNotice} ${demoMode ? styles.demoModeNotice : ""}`}>
          <div className={styles.modeHeader}>
            <span className={styles.modeLabel}>РЕЖИМ</span>
            <div className={styles.modeChoices} role="group" aria-label="Режим обработки">
              <button
                className={styles.modeChoice}
                type="button"
                aria-pressed={!demoMode}
                disabled={state.kind === "loading"}
                onClick={() => handleModeChange(false)}
              >
                AI
              </button>
              <button
                className={styles.modeChoice}
                type="button"
                aria-pressed={demoMode}
                disabled={state.kind === "loading"}
                onClick={() => handleModeChange(true)}
              >
                Демо без AI
              </button>
            </div>
          </div>
          <p className={styles.modeDescription} role="status">
            {demoMode
              ? "Демо-режим: AI не вызывается. Появится фиксированный пример; текст в поле не анализируется и не отправляется."
              : "AI-режим отправляет расшифровку в OpenAI. Запросы могут расходовать API-баланс."}
          </p>
        </div>

        <label className={styles.fieldLabel} htmlFor="meeting-transcript">
          Вставьте текст встречи
        </label>
        <p className={styles.fieldHelp} id="transcript-help">
          Подойдут заметки или полная расшифровка разговора.
        </p>
        <textarea
          ref={textareaRef}
          className={`${styles.textarea} ${validationMessage ? styles.textareaInvalid : ""}`}
          id="meeting-transcript"
          name="transcript"
          value={text}
          onChange={(event) => handleTextChange(event.currentTarget.value)}
          placeholder="Например: Договорились выпустить первую версию в пятницу…"
          autoComplete="off"
          spellCheck
          readOnly={state.kind === "loading"}
          aria-invalid={Boolean(validationMessage)}
          aria-describedby={`transcript-help transcript-counter${validationMessage ? " transcript-error" : ""}`}
          aria-errormessage={validationMessage ? "transcript-error" : undefined}
        />
        <div className={styles.fieldFooter}>
          <span
            className={styles.counter}
            id="transcript-counter"
            aria-live="off"
          >
            {isTooLong
              ? `${numberFormat.format(MAX_TRANSCRIPT_CODE_POINTS + 1)}+`
              : numberFormat.format(count)}{" "}
            / {numberFormat.format(MAX_TRANSCRIPT_CODE_POINTS)}
          </span>
          {isTooLong && <span className={styles.counterWarning}>Превышен лимит</span>}
        </div>
        {validationMessage && (
          <p className={styles.validationMessage} id="transcript-error" role="alert">
            <span aria-hidden="true">!</span>
            {validationMessage}
          </p>
        )}

        <button
          className={styles.submitButton}
          type="submit"
          disabled={state.kind === "loading" || isTooLong || retrySeconds > 0}
        >
          <span>
            {state.kind === "loading"
              ? "Обрабатываем…"
              : state.kind === "error"
                ? retrySeconds > 0
                  ? `Повторить через ${retrySeconds} с`
                  : "Повторить обработку"
                : demoMode
                  ? "Показать пример без AI"
                  : "Получить итоги встречи"}
          </span>
          {state.kind === "loading" ? (
            <span className={styles.buttonSpinner} aria-hidden="true" />
          ) : (
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
              <path d="M5 12h13M12 6l6 6-6 6" />
            </svg>
          )}
        </button>
        <p className={styles.privacyNote} id="privacy-note">
          {demoMode
            ? "Демо-режим не отправляет расшифровку и не обращается к AI."
            : "Текст передаётся в OpenAI для обработки. Приложение не сохраняет его."}
        </p>
        {statusText && <span className={styles.visuallyHidden}>{statusText}</span>}
      </form>

      <MeetingResult
        state={state}
        retrySeconds={retrySeconds}
        onRetry={() => void handleSubmit()}
        isDemo={demoMode}
      />
    </>
  );
}
