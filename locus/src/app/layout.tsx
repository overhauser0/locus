import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Locus｜教室・小中高・競合エリア分析マップ',
  description: '当社教室・小中高・他塾の商圏分析とAIエリア調査を行うマッププラットフォーム',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <body className="bg-slate-100 text-slate-900">{children}</body>
    </html>
  );
}
