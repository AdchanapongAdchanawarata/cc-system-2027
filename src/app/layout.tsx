import type { Metadata } from "next";
import { Inter, IBM_Plex_Sans_Thai, Geist_Mono } from "next/font/google";
import "./globals.css";


const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const ibmPlexThai = IBM_Plex_Sans_Thai({
  weight: ['300', '400', '500', '600', '700'],
  subsets: ["thai", "latin"],
  variable: "--font-thai",
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "CC TEAM | Creative and Communication - CC Insights",
  description: "ระบบบริหารจัดการงานและวิเคราะห์ผลการปฏิบัติงานทีมสื่อสารสร้างสรรค์ (CC TEAM) อุทยานวิทยาศาสตร์และเทคโนโลยี มหาวิทยาลัยเชียงใหม่",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
};

import GoogleSheetsAutoSyncWorker from "@/components/GoogleSheetsAutoSyncWorker";

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-theme="light"
      suppressHydrationWarning
      className={`${inter.variable} ${ibmPlexThai.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <link rel="icon" href="/favicon.ico" sizes="any" />
        <link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png" />
        <link rel="icon" type="image/png" sizes="512x512" href="/icon-512.png" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <link rel="manifest" href="/manifest.webmanifest" />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  document.documentElement.classList.remove('dark');
                  document.documentElement.setAttribute('data-theme', 'light');
                  document.documentElement.style.colorScheme = 'light';
                  localStorage.setItem('cc_theme_mode', 'light');
                } catch(e) {}

                // Purge legacy OKR & SW caches once when upgrading schema
                try {
                  var SCHEMA_TAG = 'cc_goal_ui_v37_20261223';
                  if (localStorage.getItem('cc_goal_ui_schema') !== SCHEMA_TAG) {
                    localStorage.setItem('cc_goal_ui_schema', SCHEMA_TAG);
                    localStorage.removeItem('cc_okr_settings_v1');
                    localStorage.removeItem('cc_okr_settings_v2');
                    localStorage.removeItem('cc_tr_r_kpi_settings_v3_fy70');
                    localStorage.removeItem('cc_tr_r_kpi_settings_v4_fy70');
                    if ('caches' in window) {
                      caches.keys().then(function(keys) {
                        keys.forEach(function(k) {
                          if (k !== 'cc-system-v37-survey-audit-line-severity-nohallucination-20261223') caches.delete(k);
                        });
                      });
                    }
                  }
                } catch(e) {}

                // Register Service Worker & auto-refresh once when a new worker takes control
                if ('serviceWorker' in navigator && window.location.protocol === 'https:') {
                  var refreshing = false;
                  navigator.serviceWorker.addEventListener('controllerchange', function() {
                    if (refreshing) return;
                    if (sessionStorage.getItem('cc_sw_reloaded_v29')) return;
                    refreshing = true;
                    sessionStorage.setItem('cc_sw_reloaded_v29', '1');
                    window.location.reload();
                  });
                  window.addEventListener('load', function() {
                    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(function(reg) {
                      reg.update().catch(function() {});
                    }).catch(function() {});
                  });
                }
              })();
            `,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col">
        {children}
        <GoogleSheetsAutoSyncWorker />
        <div id="cc-datepicker-portal" className="relative z-[100090]" />
      </body>
    </html>
  );
}
