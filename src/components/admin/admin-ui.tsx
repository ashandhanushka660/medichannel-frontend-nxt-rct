import type { ReactNode } from "react";
import styles from "./admin-ui.module.css";

export function AdminPanel({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={styles.panel}>
      <header className={styles.panelHeader}>
        <div>
          <h2>{title}</h2>
          {description && <p>{description}</p>}
        </div>
        {action}
      </header>
      <div className={styles.panelBody}>{children}</div>
    </section>
  );
}

export function AdminMessage({
  children,
  tone,
}: {
  children: ReactNode;
  tone: "error" | "success" | "info";
}) {
  const toneClass =
    tone === "error"
      ? styles.messageError
      : tone === "success"
        ? styles.messageSuccess
        : "";

  return (
    <p
      className={`${styles.message}${toneClass ? ` ${toneClass}` : ""}`}
      role={tone === "error" ? "alert" : "status"}
    >
      {children}
    </p>
  );
}
