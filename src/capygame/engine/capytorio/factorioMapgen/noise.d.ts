export interface FactorioNoiseProgram {
  run(
    xs: Float32Array,
    ys: Float32Array,
    grid: { x0: number | Float32Array; y0: number | Float32Array; w?: number } | null
  ): Float32Array[];
}

export interface FactorioNoiseApi {
  wasm(on?: boolean): boolean;
  heapUsed(): number;
  resetHeap(): void;
  compile(
    defs: Record<string, unknown>,
    mgs: unknown,
    outputs: Array<{ src: string | number; def?: unknown }>
  ): FactorioNoiseProgram;
}

export declare const FactorioNoise: FactorioNoiseApi;
export default FactorioNoise;
