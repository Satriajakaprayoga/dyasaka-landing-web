import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import PWARegister from "@/components/PWARegister";
import { getFaviconUrl } from "@/lib/company-profile";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-jakarta",
});

export async function generateMetadata(): Promise<Metadata> {
  const faviconUrl = await getFaviconUrl();
  return {
    title: "Dyasaka Decoration",
    description: "Dekorasi balon untuk acara spesial Anda",
    applicationName: "Dyasaka Decoration",
    icons: faviconUrl
      ? { icon: [{ url: faviconUrl }], apple: faviconUrl }
      : {
          icon: [
            { url: "/brand/wayang-favicon.svg", type: "image/svg+xml" },
            { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
          ],
          apple: "/icons/apple-touch-icon.png",
        },
    appleWebApp: {
      capable: true,
      statusBarStyle: "default",
      title: "Dyasaka",
    },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#111827",
};

// Admin-only dark theme: applied before first paint on admin panel pages
// so there is no light flash. The admin panel layout owns the class while
// mounted; login and public pages always start light.
const adminThemeScript = `(function(){try{var p=window.location.pathname;var isAdmin=p==="/admin"||(p.indexOf("/admin/")===0&&p.indexOf("/admin/login")!==0);if(isAdmin&&localStorage.getItem("admin-theme")==="dark"){document.documentElement.classList.add("dark");}else{document.documentElement.classList.remove("dark");}}catch(e){}})();`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id" className={jakarta.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: adminThemeScript }} />
      </head>
      <body className="font-sans">
        {children}
        <PWARegister />
      </body>
    </html>
  );
}
