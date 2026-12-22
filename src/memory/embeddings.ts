import { pipeline } from "@huggingface/transformers";
import {
  MemoryFactSchema,
  MemoryVectorSchema,
  MEMORY_VECTOR_DIMENSION,
} from "../models/memory.js";

const MODEL_ID = "Xenova/all-MiniLM-L6-v2";

export interface FeatureExtractionOutput {
  dims: number[];
  data: ArrayLike<number | bigint>;
}

export type FeatureExtractionPipeline = (
  text: string,
  options: { pooling: "mean"; normalize: true },
) => Promise<FeatureExtractionOutput>;

export type FeatureExtractionLoader = () => Promise<FeatureExtractionPipeline>;
export type EmbedText = (text: string) => Promise<Float32Array>;

const defaultLoader: FeatureExtractionLoader = async () =>
  pipeline("feature-extraction", MODEL_ID);

export function createEmbeddingService(
  loadExtractor: FeatureExtractionLoader = defaultLoader,
): EmbedText {
  let extractorPromise: Promise<FeatureExtractionPipeline> | undefined;

  return async (text: string): Promise<Float32Array> => {
    const parsedText = MemoryFactSchema.parse(text);
    if (!extractorPromise) {
      extractorPromise = loadExtractor().catch((error: unknown) => {
        extractorPromise = undefined;
        throw error;
      });
    }

    const extractor = await extractorPromise;
    const output = await extractor(parsedText, {
      pooling: "mean",
      normalize: true,
    });
    if (
      output.dims.length !== 2 ||
      output.dims[0] !== 1 ||
      output.dims[1] !== MEMORY_VECTOR_DIMENSION ||
      output.data.length !== MEMORY_VECTOR_DIMENSION
    ) {
      throw new RangeError(
        `Embedding model must return one ${MEMORY_VECTOR_DIMENSION}-dimension vector`,
      );
    }

    const vector = MemoryVectorSchema.parse(
      new Float32Array(Array.from(output.data, Number)),
    );
    const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
    if (Math.abs(norm - 1) > 0.001) {
      throw new RangeError("Embedding model returned a non-normalized vector");
    }
    return vector;
  };
}

export const embedText = createEmbeddingService();
