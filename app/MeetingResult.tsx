import type { MeetingSummary } from "@/lib/meeting";
import styles from "./meeting.module.css";

export type MeetingViewState =
  | { kind: "idle"; validation?: "empty" }
  | { kind: "loading" }
  | { kind: "success"; result: MeetingSummary }
  | { kind: "error"; message: string; retryUntil?: number };

type MeetingResultProps = {
  state: MeetingViewState;
  retrySeconds: number;
  onRetry: () => void;
  isDemo: boolean;
};

function SparkIcon() {
  return (
    <svg
      aria-hidden="true"
      className={styles.emptyIcon}
      viewBox="0 0 56 56"
      fill="none"
    >
      <rect x="5" y="7" width="46" height="42" rx="14" />
      <path d="M18 21h20M18 28h13M18 35h8" />
      <path d="m40 34 1.7 4.3L46 40l-4.3 1.7L40 46l-1.7-4.3L34 40l4.3-1.7L40 34Z" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7v5l3.2 2" />
    </svg>
  );
}

export default function MeetingResult({
  state,
  retrySeconds,
  onRetry,
  isDemo,
}: MeetingResultProps) {
  if (state.kind === "idle") {
    return (
      <section className={styles.outputPanel} aria-labelledby="result-heading">
        <div className={styles.panelHeading}>
          <div>
            <p className={styles.panelKicker}>РЕЗУЛЬТАТ</p>
            <h2 className={styles.panelTitle} id="result-heading">
              Итоги и задачи
            </h2>
          </div>
          <span className={styles.panelIndex} aria-hidden="true">
            02
          </span>
        </div>
        <div className={styles.emptyState}>
          <SparkIcon />
          <h3>Здесь появятся главные договорённости</h3>
          <p>Добавьте расшифровку встречи, чтобы увидеть резюме и поручения.</p>
        </div>
        <p className={styles.outputFootnote}>
          Итоги будут сформулированы на русском языке.
        </p>
      </section>
    );
  }

  if (state.kind === "loading") {
    return (
      <section
        className={styles.outputPanel}
        aria-labelledby="result-heading"
        aria-busy="true"
      >
        <div className={styles.panelHeading}>
          <div>
            <p className={styles.panelKicker}>РЕЗУЛЬТАТ</p>
            <h2 className={styles.panelTitle} id="result-heading">
              Итоги и задачи
            </h2>
          </div>
          <span className={styles.panelIndex} aria-hidden="true">
            02
          </span>
        </div>
        <div className={styles.processingState} role="status" aria-live="polite">
          <span className={styles.spinner} aria-hidden="true" />
          <div>
            <h3>Собираем итоги встречи</h3>
            <p>Проверяем решения и связываем задачи с их исполнителями.</p>
          </div>
        </div>
      </section>
    );
  }

  if (state.kind === "error") {
    return (
      <section className={styles.outputPanel} aria-labelledby="result-heading">
        <div className={styles.panelHeading}>
          <div>
            <p className={styles.panelKicker}>РЕЗУЛЬТАТ</p>
            <h2 className={styles.panelTitle} id="result-heading">
              Не удалось обработать встречу
            </h2>
          </div>
          <span className={styles.errorMark} aria-hidden="true">
            !
          </span>
        </div>
        <div className={styles.errorState} role="alert">
          <p>{state.message}</p>
          {retrySeconds > 0 ? (
            <p className={styles.cooldownText}>
              Можно повторить через {retrySeconds} {pluralSeconds(retrySeconds)}.
            </p>
          ) : (
            <button
              className={styles.retryButton}
              type="button"
              onClick={onRetry}
            >
              Повторить обработку
              <span aria-hidden="true">↗</span>
            </button>
          )}
        </div>
      </section>
    );
  }

  const { result } = state;
  return (
    <section className={styles.outputPanel} aria-labelledby="result-heading">
      <div className={styles.panelHeading}>
        <div>
          <p className={styles.panelKicker}>РЕЗУЛЬТАТ</p>
          <h2 className={styles.panelTitle} id="result-heading">
            Итоги и задачи
          </h2>
        </div>
        <span className={styles.successMark} aria-label="Обработка завершена">
          <svg aria-hidden="true" viewBox="0 0 20 20" fill="none">
            <path d="m4.5 10.1 3.4 3.4 7.6-7.6" />
          </svg>
        </span>
      </div>

      <div className={styles.summaryBlock}>
        {isDemo && (
          <div className={styles.demoResultNotice} role="status">
            <strong>Демо — без доступа к AI</strong>
            <span>Это фиксированный пример, он не основан на тексте в поле.</span>
          </div>
        )}
        <h3>Коротко о главном</h3>
        <p>{result.summary}</p>
      </div>

      <div className={styles.tasksBlock}>
        <div className={styles.tasksHeading}>
          <h3>Задачи</h3>
          {result.tasks.length > 0 && (
            <span className={styles.taskCount}>
              {result.tasks.length}
            </span>
          )}
        </div>
        {result.tasks.length === 0 ? (
          <div className={styles.noTasks}>
            <span aria-hidden="true">✓</span>
            <p>Поручений не было</p>
          </div>
        ) : (
          <ol className={styles.taskList}>
            {result.tasks.map((task, index) => (
              <li className={styles.taskItem} key={`${index}-${task.action}`}>
                <span className={styles.taskNumber} aria-hidden="true">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div className={styles.taskContent}>
                  <p>{task.action}</p>
                  {(task.assignee || task.deadline) && (
                    <div className={styles.taskMeta}>
                      {task.assignee && <span>{task.assignee}</span>}
                      {task.deadline && (
                        <span className={styles.deadline}>
                          <ClockIcon />
                          {task.deadline}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
      <p className={styles.outputFootnote}>
        Исполнитель и срок показаны только там, где они названы во встрече.
      </p>
    </section>
  );
}

function pluralSeconds(value: number): string {
  const lastTwo = value % 100;
  if (lastTwo >= 11 && lastTwo <= 14) return "секунд";
  const last = value % 10;
  if (last === 1) return "секунду";
  if (last >= 2 && last <= 4) return "секунды";
  return "секунд";
}
