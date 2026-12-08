import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "던휘트니스 삼성점 · 회원 관리",
  description: "PT샵 회원/예약/매출 관리 시스템",
  // 휴대폰 홈 화면에 추가했을 때 보이는 앱 아이콘(DAWN 주황 로고)
  icons: {
    apple: [{ url: "/dawn-apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

// 휴대폰에서 처음부터 기기 폭에 맞춰 그린다. 손가락으로 확대·축소하는 기능은 막지 않는다(maximumScale/userScalable 미지정).
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ko"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
