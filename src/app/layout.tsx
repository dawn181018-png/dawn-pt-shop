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

// 아이폰 홈 화면 앱을 여는 순간(서버가 첫 화면을 보내기 전)에 검은 화면 대신 보여 줄 시작 화면 그림.
// 아이폰은 기기 화면 크기와 딱 맞는 그림만 쓰므로 기종별 크기(폭, 높이, 배율)를 모두 적어 둔다.
const STARTUP_SIZES: [number, number, number][] = [
  [440, 956, 3],
  [430, 932, 3],
  [420, 912, 3],
  [402, 874, 3],
  [393, 852, 3],
  [390, 844, 3],
  [428, 926, 3],
  [375, 812, 3],
  [414, 896, 3],
  [414, 896, 2],
  [375, 667, 2],
  [414, 736, 3],
];
const startupImage = STARTUP_SIZES.map(([w, h, r]) => ({
  url: `/startup/dawn-${w * r}x${h * r}.png`,
  media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait)`,
}));

export const metadata: Metadata = {
  title: "던휘트니스 삼성점 · 회원 관리",
  description: "PT샵 회원/예약/매출 관리 시스템",
  // 휴대폰 홈 화면에 추가했을 때 보이는 앱 아이콘(DAWN 주황 로고)
  icons: {
    apple: [{ url: "/dawn-apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    title: "DAWN",
    statusBarStyle: "default",
    startupImage,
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
      <head>
        {/* 예전 아이폰(iOS)은 이 표시가 있어야 홈 화면 앱 시작 그림(검은 화면 대신 로고)을 쓴다 */}
        <meta name="apple-mobile-web-app-capable" content="yes" />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
