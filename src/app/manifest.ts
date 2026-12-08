import type { MetadataRoute } from "next";

// 휴대폰 홈 화면 앱 정보. 앱을 여는 순간(첫 화면이 오기 전) 휴대폰이 검은 화면 대신
// 이 배경색(DAWN 주황)과 로고를 보여 준다. 회원 정보는 들어 있지 않다.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "던휘트니스 삼성점 · 회원 관리",
    short_name: "DAWN",
    start_url: "/",
    display: "standalone",
    background_color: "#FF5F11",
    theme_color: "#FF5F11",
    icons: [
      { src: "/dawn-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/dawn-icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
