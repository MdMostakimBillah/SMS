import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import { Inter, Noto_Sans_Bengali } from 'next/font/google'
import '@/index.css'
import '@/styles/premium-theme.css'

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-inter',
})

const notoSansBengali = Noto_Sans_Bengali({
  subsets: ['bengali', 'latin'],
  weight: ['400', '500', '600', '700', '800'],
  display: 'swap',
  variable: '--font-bengali',
})

export const metadata: Metadata = {
  title: 'SOMONNOY',
  description: 'SOMONNOY — School Management System Admin Panel',
  robots: { index: false, follow: false },
  manifest: '/manifest.json',
  icons: {
    icon: [{ url: '/favicon.svg', type: 'image/svg+xml' }],
  },
  openGraph: {
    title: 'SOMONNOY',
    description: 'School Management System Admin Panel',
    type: 'website',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#6366f1',
}

const PRE_PAINT_THEME_SCRIPT = `
(function () {
  try {
    var theme = null;
    var slug = null, userId = null;
    try {
      slug = sessionStorage.getItem('edutech_inst_slug') || localStorage.getItem('edutech_inst_slug');
      userId = sessionStorage.getItem('edutech_user_id') || localStorage.getItem('edutech_user_id');
      if (!slug && window.location && window.location.pathname) {
        var m = window.location.pathname.match(/^\\/i\\/([^/]+)/);
        if (m && m[1] && m[1] !== 'super-admin') slug = m[1];
      }
      if (!userId) {
        var offRaw = localStorage.getItem('edutech_offline_session');
        if (offRaw) {
          var off = JSON.parse(offRaw);
          if (off && off.user && (off.user.email || off.user.id)) {
            userId = off.user.email || off.user.id;
          }
          if (!slug && off && off.slug) slug = off.slug;
        }
      }
    } catch (e) {}
    if (!userId) {
      try {
        var guestTheme = localStorage.getItem('edutech_guest_theme');
        if (guestTheme === 'light' || guestTheme === 'dark' || guestTheme === 'system') {
          theme = guestTheme;
        }
      } catch (e) {}
    }
    if (!theme) {
      var keys = [];
      if (slug && userId) keys.push('edutech-settings_' + slug + '_' + userId);
      if (userId) keys.push('edutech-settings_user_' + userId);
      if (!userId) {
        if (slug) keys.push('edutech-settings_' + slug);
        keys.push('edutech-settings');
      }
      for (var i = 0; i < keys.length; i++) {
        try {
          var raw = localStorage.getItem(keys[i]);
          if (!raw) continue;
          var parsed = JSON.parse(raw);
          var t = (parsed && parsed.state && parsed.state.theme) || parsed.theme;
          if (t === 'light' || t === 'dark' || t === 'system') { theme = t; break; }
        } catch (e) {}
      }
    }
    var dark;
    if (theme === 'dark') {
      dark = true;
    } else if (theme === 'light') {
      dark = false;
    } else if (theme === 'system') {
      dark = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    } else if (userId) {
      dark = true;
    } else {
      dark = !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    }
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    document.documentElement.classList.toggle('dark', dark);
    try { document.documentElement.style.colorScheme = dark ? 'dark' : 'light'; } catch (e) {}
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta && dark) meta.setAttribute('content', '#0f0f0f');
  } catch (e) {}
})();
`

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${notoSansBengali.variable}`} suppressHydrationWarning>
      <head>
        <style
          dangerouslySetInnerHTML={{
            __html: `
              html { background: #ffffff; }
              html[data-theme='dark'] { background: #0f0f0f; }
              html[data-theme='dark'] #splash { background: #0f0f0f !important; }
            `,
          }}
        />
        <script dangerouslySetInnerHTML={{ __html: PRE_PAINT_THEME_SCRIPT }} />
      </head>
      <body>
        <noscript>You need to enable JavaScript to run this app.</noscript>
        <div id="root">{children}</div>
        <div id="modal-root" />
      </body>
    </html>
  )
}
