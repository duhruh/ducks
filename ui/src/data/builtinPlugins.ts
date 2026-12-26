import type { PluginInfo, PluginParameter } from "../types/models";

export type BuiltinParamKind = "float" | "bool" | "choice";

export interface BuiltinParamSpec {
  name: string;
  kind: BuiltinParamKind;
  min: number;
  max: number;
  defaultValue: number;
  step?: number;
  unit?: string;
  choices?: string[];
  description?: string;
}

export interface BuiltinPluginSpec {
  name: string;
  descriptiveName: string;
  category: string;
  tagline: string;
  parameters: BuiltinParamSpec[];
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function rawToNormalized(spec: BuiltinParamSpec, rawValue: number): number {
  if (spec.kind === "bool") {
    return rawValue >= 0.5 ? 1 : 0;
  }
  if (spec.kind === "choice") {
    const count = Math.max(2, spec.choices?.length ?? 2);
    return clamp01(rawValue / (count - 1));
  }
  const span = spec.max - spec.min;
  if (span <= 0) {
    return 0;
  }
  return clamp01((rawValue - spec.min) / span);
}

export function normalizedToRaw(spec: BuiltinParamSpec, normalizedValue: number): number {
  const n = clamp01(normalizedValue);
  if (spec.kind === "bool") {
    return n >= 0.5 ? 1 : 0;
  }
  if (spec.kind === "choice") {
    const count = Math.max(2, spec.choices?.length ?? 2);
    return Math.round(n * (count - 1));
  }
  return spec.min + n * (spec.max - spec.min);
}

export function formatParamValue(spec: BuiltinParamSpec, normalizedValue: number): string {
  const raw = normalizedToRaw(spec, normalizedValue);
  if (spec.kind === "bool") {
    return raw >= 0.5 ? "On" : "Off";
  }
  if (spec.kind === "choice") {
    const idx = Math.round(raw);
    return spec.choices?.[idx] ?? String(idx);
  }
  const step = spec.step ?? 0.1;
  const decimals = step >= 1 ? 0 : 1;
  const numStr = raw.toFixed(decimals);
  if (!spec.unit) {
    return numStr;
  }
  if (spec.unit === "%" || spec.unit === ":1") {
    return `${numStr}${spec.unit}`;
  }
  return `${numStr} ${spec.unit}`;
}

export const BUILTIN_PLUGINS: BuiltinPluginSpec[] = [
  {
    name: "Ducks Denoise",
    descriptiveName: "Ducks Denoise",
    category: "Restoration",
    tagline: "True-stereo AI (RNNoise) & in-house Studio Spectral noise reduction.",
    parameters: [
      {
        name: "Mode",
        kind: "choice",
        min: 0,
        max: 1,
        defaultValue: 0,
        choices: ["AI", "Studio"],
        description: "AI removes keyboards & clicks; Studio is gentle for fans/hiss.",
      },
      {
        name: "Strength",
        kind: "float",
        min: 0,
        max: 100,
        defaultValue: 85,
        step: 1,
        unit: "%",
      },
      {
        name: "High-Pass",
        kind: "float",
        min: 20,
        max: 200,
        defaultValue: 75,
        step: 1,
        unit: "Hz",
      },
      {
        name: "Bypass",
        kind: "bool",
        min: 0,
        max: 1,
        defaultValue: 0,
      },
    ],
  },
  {
    name: "Ducks Gate",
    descriptiveName: "Ducks Gate",
    category: "Dynamics",
    tagline: "Smooth downward expander/gate that softens room noise between words.",
    parameters: [
      { name: "Threshold", kind: "float", min: -70, max: 0, defaultValue: -42, step: 0.1, unit: "dB" },
      { name: "Range", kind: "float", min: -60, max: 0, defaultValue: -24, step: 0.1, unit: "dB" },
      { name: "Ratio", kind: "float", min: 1.5, max: 10, defaultValue: 3.0, step: 0.1, unit: ":1" },
      { name: "Attack", kind: "float", min: 0.5, max: 50, defaultValue: 4.0, step: 0.1, unit: "ms" },
      { name: "Hold", kind: "float", min: 0, max: 400, defaultValue: 80, step: 1, unit: "ms" },
      { name: "Release", kind: "float", min: 20, max: 600, defaultValue: 160, step: 1, unit: "ms" },
      { name: "Bypass", kind: "bool", min: 0, max: 1, defaultValue: 0 },
    ],
  },
  {
    name: "Ducks EQ",
    descriptiveName: "Ducks EQ",
    category: "EQ",
    tagline: "4-band voice shaping EQ with rumble cut, warmth, mud cut, and air.",
    parameters: [
      { name: "High-Pass", kind: "float", min: 20, max: 250, defaultValue: 80, step: 1, unit: "Hz" },
      { name: "Low Gain", kind: "float", min: -12, max: 12, defaultValue: 2.0, step: 0.1, unit: "dB" },
      { name: "Mid Freq", kind: "float", min: 200, max: 3000, defaultValue: 350, step: 1, unit: "Hz" },
      { name: "Mid Gain", kind: "float", min: -12, max: 12, defaultValue: -2.0, step: 0.1, unit: "dB" },
      { name: "High Gain", kind: "float", min: -12, max: 12, defaultValue: 2.5, step: 0.1, unit: "dB" },
      { name: "Output", kind: "float", min: -12, max: 12, defaultValue: 0.0, step: 0.1, unit: "dB" },
      { name: "Bypass", kind: "bool", min: 0, max: 1, defaultValue: 0 },
    ],
  },
  {
    name: "Ducks Comp",
    descriptiveName: "Ducks Comp",
    category: "Dynamics",
    tagline: "Soft-knee vocal compressor that keeps whispers clear and peaks balanced.",
    parameters: [
      { name: "Threshold", kind: "float", min: -48, max: 0, defaultValue: -20, step: 0.1, unit: "dB" },
      { name: "Ratio", kind: "float", min: 1.0, max: 12.0, defaultValue: 3.2, step: 0.1, unit: ":1" },
      { name: "Attack", kind: "float", min: 1.0, max: 80.0, defaultValue: 10.0, step: 0.5, unit: "ms" },
      { name: "Release", kind: "float", min: 20, max: 500, defaultValue: 120, step: 1, unit: "ms" },
      { name: "Makeup", kind: "float", min: 0, max: 24, defaultValue: 6.0, step: 0.1, unit: "dB" },
      { name: "Mix", kind: "float", min: 0, max: 100, defaultValue: 100, step: 1, unit: "%" },
      { name: "Bypass", kind: "bool", min: 0, max: 1, defaultValue: 0 },
    ],
  },
  {
    name: "Ducks De-Esser",
    descriptiveName: "Ducks De-Esser",
    category: "Dynamics",
    tagline: "Dynamic split-band sibilance controller that softens harsh S and T sounds.",
    parameters: [
      { name: "Threshold", kind: "float", min: -45, max: 0, defaultValue: -22, step: 0.1, unit: "dB" },
      { name: "Frequency", kind: "float", min: 4000, max: 10000, defaultValue: 6500, step: 50, unit: "Hz" },
      { name: "Range", kind: "float", min: 0, max: 15, defaultValue: 6.0, step: 0.1, unit: "dB" },
      { name: "Bypass", kind: "bool", min: 0, max: 1, defaultValue: 0 },
    ],
  },
  {
    name: "Ducks Limiter",
    descriptiveName: "Ducks Limiter",
    category: "Dynamics",
    tagline: "3 ms lookahead brickwall safety limiter that prevents clipping.",
    parameters: [
      { name: "Input Gain", kind: "float", min: -6, max: 18, defaultValue: 0.0, step: 0.1, unit: "dB" },
      { name: "Ceiling", kind: "float", min: -12, max: 0, defaultValue: -1.0, step: 0.1, unit: "dB" },
      { name: "Release", kind: "float", min: 10, max: 300, defaultValue: 80, step: 1, unit: "ms" },
      { name: "Bypass", kind: "bool", min: 0, max: 1, defaultValue: 0 },
    ],
  },
  {
    name: "Ducks Utility",
    descriptiveName: "Ducks Utility",
    category: "Utility",
    tagline: "Gain, constant-power pan, mono/channel routing, and phase invert.",
    parameters: [
      { name: "Gain", kind: "float", min: -24, max: 24, defaultValue: 0.0, step: 0.1, unit: "dB" },
      { name: "Pan", kind: "float", min: -100, max: 100, defaultValue: 0, step: 1, unit: "%" },
      {
        name: "Mono Mode",
        kind: "choice",
        min: 0,
        max: 3,
        defaultValue: 0,
        choices: ["Stereo", "Sum L+R", "Copy Left", "Copy Right"],
      },
      { name: "Phase Invert", kind: "bool", min: 0, max: 1, defaultValue: 0 },
      { name: "Bypass", kind: "bool", min: 0, max: 1, defaultValue: 0 },
    ],
  },
];

const BUILTIN_SPEC_MAP = new Map<string, BuiltinPluginSpec>(
  BUILTIN_PLUGINS.map((spec) => [spec.name, spec])
);

export function getBuiltinPluginSpec(name?: string | null): BuiltinPluginSpec | undefined {
  if (!name) return undefined;
  return BUILTIN_SPEC_MAP.get(name);
}

export function isBuiltinDucksPlugin(plugin?: PluginInfo | null): boolean {
  if (!plugin) return false;
  return (
    (plugin.pluginFormatName ?? "").toUpperCase() === "DUCKS" ||
    BUILTIN_SPEC_MAP.has(plugin.name)
  );
}

export function formatBuiltinParamValue(
  pluginName: string,
  paramName: string,
  normalizedValue: number
): string {
  const spec = BUILTIN_SPEC_MAP.get(pluginName)?.parameters.find(
    (p) => p.name === paramName
  );
  if (!spec) {
    return normalizedValue.toFixed(2);
  }
  return formatParamValue(spec, normalizedValue);
}

export function buildBuiltinPluginInfo(
  name: string,
  overrides: Record<string, number> = {}
): PluginInfo {
  const spec = BUILTIN_SPEC_MAP.get(name);
  if (!spec) {
    throw new Error(`Unknown built-in Ducks plugin: ${name}`);
  }

  const parameters: PluginParameter[] = spec.parameters.map((paramSpec) => {
    const rawVal = overrides[paramSpec.name] ?? paramSpec.defaultValue;
    const normalized = rawToNormalized(paramSpec, rawVal);
    return {
      name: paramSpec.name,
      value: normalized,
      defaultValue: rawToNormalized(paramSpec, paramSpec.defaultValue),
      label: paramSpec.unit ?? "",
      isDiscrete: paramSpec.kind !== "float",
      isBoolean: paramSpec.kind === "bool",
      isAutomatable: true,
    };
  });

  return {
    name: spec.name,
    descriptiveName: spec.descriptiveName,
    pluginFormatName: "Ducks",
    manufacturerName: "Ducks Audio",
    category: spec.category,
    version: "1.0.0",
    fileOrIdentifier: `ducks://builtin/${spec.name}`,
    isInstrument: false,
    numInputChannels: 2,
    numOutputChannels: 2,
    acceptsMidi: false,
    producesMidi: false,
    parameters,
  };
}
