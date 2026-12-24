import MeetingForm from "./MeetingForm";
import styles from "./meeting.module.css";

export default function HomePage() {
  return (
    <>
      <header className={styles.siteHeader}>
        <div className={styles.headerInner}>
          <a className={styles.wordmark} href="/" aria-label="Итоги встречи, главная">
            <span className={styles.wordmarkSymbol} aria-hidden="true">
              и
            </span>
            <span className={styles.wordmarkText}>
              итоги<span>встречи</span>
            </span>
          </a>
          <div className={styles.headerNote}>
            <span className={styles.headerDot} aria-hidden="true" />
            Спокойно. Точно. По делу.
          </div>
        </div>
      </header>

      <main className={styles.main}>
        <section className={styles.hero} aria-labelledby="page-title">
          <div className={styles.heroEyebrow}>
            <span className={styles.heroLine} aria-hidden="true" />
            ИЗ РАСШИФРОВКИ — В ДОГОВОРЁННОСТИ
          </div>
          <h1 id="page-title">
            Договорённости
            <br />
            <span>перед глазами.</span>
          </h1>
          <p className={styles.heroCopy}>
            Вставьте текст встречи — получите короткое резюме и задачи, о которых
            действительно договорились.
          </p>
          <div className={styles.heroDetails}>
            <span>
              <span className={styles.detailCheck} aria-hidden="true">
                ✓
              </span>
              Решения отдельно от предложений
            </span>
            <span>
              <span className={styles.detailCheck} aria-hidden="true">
                ✓
              </span>
              Без выдуманных исполнителей и сроков
            </span>
          </div>
        </section>

        <div className={styles.workspace}>
          <MeetingForm />
        </div>

        <footer className={styles.footer}>
          <span>В приложении текст есть только в памяти этой страницы.</span>
          <span>Только текст, ясные итоги и следующий шаг.</span>
        </footer>
      </main>
    </>
  );
}
