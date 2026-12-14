export interface StationName {
  en: string;
  hi: string;
  pa: string;
}

/** Tri-lingual name-board text (English / Hindi / Punjabi) for the Delhi–Amritsar corridor.
 *  Spellings should be checked against official Indian Railways name boards before release. */
export const stationNames: Record<string, StationName> = {
  NDLS: { en: 'NEW DELHI', hi: 'नई दिल्ली', pa: 'ਨਵੀਂ ਦਿੱਲੀ' },
  SNP: { en: 'SONIPAT', hi: 'सोनीपत', pa: 'ਸੋਨੀਪਤ' },
  PNP: { en: 'PANIPAT JN', hi: 'पानीपत जं.', pa: 'ਪਾਨੀਪਤ ਜੰ.' },
  KUN: { en: 'KARNAL', hi: 'करनाल', pa: 'ਕਰਨਾਲ' },
  KKDE: { en: 'KURUKSHETRA JN', hi: 'कुरुक्षेत्र जं.', pa: 'ਕੁਰੂਕਸ਼ੇਤਰ ਜੰ.' },
  UMB: { en: 'AMBALA CANTT', hi: 'अम्बाला छावनी', pa: 'ਅੰਬਾਲਾ ਛਾਉਣੀ' },
  RPJ: { en: 'RAJPURA JN', hi: 'राजपुरा जं.', pa: 'ਰਾਜਪੁਰਾ ਜੰ.' },
  KNN: { en: 'KHANNA', hi: 'खन्ना', pa: 'ਖੰਨਾ' },
  LDH: { en: 'LUDHIANA JN', hi: 'लुधियाना जं.', pa: 'ਲੁਧਿਆਣਾ ਜੰ.' },
  PGW: { en: 'PHAGWARA JN', hi: 'फगवाड़ा जं.', pa: 'ਫਗਵਾੜਾ ਜੰ.' },
  JUC: { en: 'JALANDHAR CITY', hi: 'जालंधर सिटी', pa: 'ਜਲੰਧਰ ਸਿਟੀ' },
  BEAS: { en: 'BEAS', hi: 'ब्यास', pa: 'ਬਿਆਸ' },
  ASR: { en: 'AMRITSAR JN', hi: 'अमृतसर जं.', pa: 'ਅੰਮ੍ਰਿਤਸਰ ਜੰ.' },
};
