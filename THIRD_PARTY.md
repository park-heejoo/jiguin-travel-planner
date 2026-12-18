# 외부 라이브러리와 데이터 출처

## 저장소에 포함한 구성 요소

| 구성 요소 | 용도 | 라이선스 원문 |
| --- | --- | --- |
| Firebase JavaScript SDK | 인증 및 Cloud Firestore 동기화 | [Apache 2.0 및 번들 의존성 고지](public/assets/Firebase-LICENSE.txt) |
| Leaflet | 지도 조작과 핀 표시 | [BSD 2-Clause](public/assets/Leaflet-LICENSE.txt) |
| Protomaps Leaflet | 벡터 타일 표시 | [BSD 3-Clause](public/assets/Protomaps-LICENSE.txt) |
| Lucide 및 Feather | 화면 아이콘 | [ISC 및 MIT](public/assets/Lucide-LICENSE.txt) |
| SUIT | 기본 글꼴 | [SIL OFL 1.1](public/assets/fonts/SUIT-LICENSE.txt) |
| Pretendard | 대체 글꼴 | [SIL OFL 1.1](public/assets/Pretendard-LICENSE.txt) |

## 저장소에 포함한 데이터

- [OurAirports](https://ourairports.com/data/)의 공개 공항 데이터에서 공항 코드, 국가, 좌표와 명칭을 추려 [공항 목록](public/airport-data.js)을 만들었습니다. 공항 코드가 있어도 해당 날짜에 항공편이 운항한다는 뜻은 아닙니다.
- [Natural Earth 1:10m Admin 0 Countries](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-0-countries/)의 국가 경계 자료를 [좌표 보정 모듈](public/mainland.js)에 사용합니다. 경계가 단순화되어 해안과 국경 근처에서는 위치 확인이 필요할 수 있습니다.

## 실행 중 연결하는 서비스

- 지도는 [OpenFreeMap](https://openfreemap.org/)의 벡터 타일과 [OpenMapTiles](https://openmaptiles.org/) 스키마를 사용합니다. 지도 데이터는 [© OpenStreetMap 기여자](https://www.openstreetmap.org/copyright)가 제공합니다.
- 장소명과 주소는 [Photon](https://photon.komoot.io/)으로 검색합니다. 별도 설정으로 [Geoapify](https://www.geoapify.com/)를 사용할 수 있습니다.
- 장소 공유 링크는 [Google 지도](https://www.google.com/maps)와 [고덕지도](https://www.amap.com/) 형식을 지원합니다. 고덕지도의 [단일 지점 URI](https://lbs.amap.com/api/uri-api/guide/mobile-web/point/)에 들어 있는 좌표는 경도, 위도 순서로 읽습니다.
- 선택 기능인 항공편 조회에는 공공데이터포털의 [인천국제공항](https://www.data.go.kr/data/15143060/openapi.do) 및 [한국공항공사](https://www.data.go.kr/data/15158949/openapi.do) API를 사용합니다.

## 개발 참고 자료

[Maps2Location](https://github.com/pedrazadixon/maps2location)과의 비교를 위해 이전 응답 형식을 처리하는 [어댑터](resolver/external.mjs)와 모의 테스트를 보관합니다. 기본 로컬 서버와 배포용 Worker는 [독립 변환 모듈](resolver/direct.mjs)만 묶어 사용합니다. Maps2Location 서비스는 두 실행 경로에서 호출하지 않습니다.

외부 서비스의 이용 조건과 요청 한도는 각 제공처에서 확인할 수 있습니다.
