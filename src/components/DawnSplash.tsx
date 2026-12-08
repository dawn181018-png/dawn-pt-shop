// 앱을 여는 동안(서버 화면 준비·처음 데이터 불러오기) 검은/빈 화면 대신 보여 주는 DAWN 로고 화면.
// 서버에서 그린 첫 화면에도 바로 들어가므로 자바스크립트가 뜨기 전부터 주황 화면이 보인다.

export default function DawnSplash() {
  return (
    <div className="dawn-splash" role="status" aria-label="불러오는 중">
      {/* eslint-disable-next-line @next/next/no-img-element -- 공개 폴더의 작은 로고라 최적화 경로 없이 바로 띄운다 */}
      <img src="/dawn-splash.png" alt="DAWN" width={512} height={512} className="dawn-splash-logo" />
    </div>
  );
}
