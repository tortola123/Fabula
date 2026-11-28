import "@fontsource/caveat/500.css";
import "@fontsource/caveat/600.css";
import "@fontsource/caveat/700.css";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/space-grotesk/500.css";
import "@fontsource/space-grotesk/700.css";
// Optional, for an exact match to the Figma type: run `npm i @fontsource/manrope @fontsource/montserrat`, then uncomment:
// import "@fontsource/manrope/700.css";
// import "@fontsource/montserrat/500.css";
// import "@fontsource/montserrat/700.css";
import "./globals.css";
import "./figma-ui.css"; // Figma Home + Create look (loads after globals.css so it can override)
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Fabula — Say it. See it.",
  description: "Fabula listens while you talk and draws the pictures as you go, so the people you're explaining to can follow along.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
