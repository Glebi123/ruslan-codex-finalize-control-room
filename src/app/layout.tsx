import type { Metadata } from "next";
import { Noto_Sans, Roboto_Mono } from "next/font/google";
import "./globals.css";

const headingFont = Noto_Sans({
  variable: "--font-heading",
  subsets: ["latin", "cyrillic"],
  weight: ["500", "700", "800"],
});

const bodyFont = Noto_Sans({
  variable: "--font-body",
  subsets: ["latin", "cyrillic"],
  weight: ["400", "500", "600", "700"],
});

const monoFont = Roboto_Mono({
  variable: "--font-code",
  subsets: ["latin", "cyrillic"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: "Панель маршрутизации заявок ECO-SERVICE",
  description: "MVP интерфейс для ИИ-квалификации и маршрутизации заявок",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ru">
      <body className={`${headingFont.variable} ${bodyFont.variable} ${monoFont.variable} antialiased`}>
        {children}
      </body>
    </html>
  );
}

