/** Weather describes the sign of the canonical operating net cash flow in
 * the selected period. It is NOT a financial health score, forecast, or
 * judgement of net worth, debt, budget, or investment performance. */
export type LandscapeWeather = "neutral" | "sunny" | "cloudy" | "rain";

export function getFinancialWeather(netCashFlow: number | null, hidden: boolean, enabled: boolean): LandscapeWeather {
  if (!enabled || hidden || netCashFlow === null || !Number.isFinite(netCashFlow)) return "neutral";
  return netCashFlow > 0 ? "sunny" : netCashFlow < 0 ? "rain" : "cloudy";
}

/** Describe the financial signal independently of the local daylight phase. */
export const LANDSCAPE_WEATHER_LABELS: Record<LandscapeWeather, string> = {
  neutral: "Thời tiết trung tính",
  sunny: "Dòng tiền dương",
  cloudy: "Dòng tiền bằng 0",
  rain: "Dòng tiền âm",
};

/** Fixed, bounded palettes. Only a categorical weather state is passed to
 * the renderer; no amount, percentage, threshold, or user identifier. */
export const LANDSCAPE_WEATHER_PALETTES = {
  neutral: {
    sky: ["#DDEEF3","#EEF1E5","#F5F0DE"],
    sunOpacity: .95, cloudColor: "#f5f7ee", cloudOpacity: .61,
    hemisphereColor: "#d9edff", hemisphereIntensity: 1.35,
    keyColor: "#ffe4ae", keyIntensity: 3.1, fillColor: "#b0d8f1", fillIntensity: 1.1,
    environmentIntensity: .72, rain: false,
  },
  sunny: {
    sky: ["#C6E7F5","#E8F3E4","#FFF0CE"],
    sunOpacity: 1, cloudColor: "#fff9ed", cloudOpacity: .45,
    hemisphereColor: "#e4f3ff", hemisphereIntensity: 1.55,
    keyColor: "#ffe2a0", keyIntensity: 3.4, fillColor: "#b9dcf4", fillIntensity: 1.15,
    environmentIntensity: .83, rain: false,
  },
  cloudy: {
    sky: ["#BFCED9","#DEE5E9","#EDF0E7"],
    sunOpacity: .28, cloudColor: "#e3e9ec", cloudOpacity: .85,
    hemisphereColor: "#dce8f3", hemisphereIntensity: 1.5,
    keyColor: "#edf0e9", keyIntensity: 2.15, fillColor: "#c4d8ee", fillIntensity: 1.2,
    environmentIntensity: .65, rain: false,
  },
  rain: {
    sky: ["#9BAFC4","#C0D1DF","#DFE7E8"],
    sunOpacity: .08, cloudColor: "#b8c5d3", cloudOpacity: .95,
    hemisphereColor: "#c5ddf4", hemisphereIntensity: 1.52,
    keyColor: "#d7e5fa", keyIntensity: 1.75, fillColor: "#a9c5e5", fillIntensity: 1.22,
    environmentIntensity: .59, rain: true,
  },
} as const;

export function getLandscapeWeatherPalette(weather: LandscapeWeather) {
  return LANDSCAPE_WEATHER_PALETTES[weather] ?? LANDSCAPE_WEATHER_PALETTES.neutral;
}
