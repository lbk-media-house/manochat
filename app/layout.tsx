import './globals.css';
import { cookies } from 'next/headers';
import { Providers } from './providers';
export const metadata = {title: 'ManoChat', description: 'Respostas no Instagram por palavra-chave'};
export default async function RootLayout({children}: {children: React.ReactNode}) {
  return <html lang="pt-BR" className={(await cookies()).get('theme')?.value === 'light' ? '' : 'dark'}>
    <body className="min-h-svh bg-background font-sans text-foreground antialiased">
      <Providers>{children}</Providers>
    </body>
  </html>;
}
