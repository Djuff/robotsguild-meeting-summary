import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Итоги встречи — договорённости и задачи",
  description:
    "Краткое резюме встречи и список согласованных задач по тексту расшифровки.",
  robots: { index: false, follow: false },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
