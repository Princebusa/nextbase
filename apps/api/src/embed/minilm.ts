import { env, pipeline, type FeatureExtractionPipeline } from "@huggingface/transformers"
import { resolve } from "node:path"
import { config, repoRootPath } from "../config.js"
import { DependencyError } from "../llm/errors.js"

const onnxModelByName: Record<string, string> = {
  "sentence-transformers/all-minilm-l6-v2": "onnx-community/all-MiniLM-L6-v2-ONNX",
  "sentence-transformers/all-MiniLM-L6-v2": "onnx-community/all-MiniLM-L6-v2-ONNX",
}

env.cacheDir = resolve(repoRootPath, ".cache", "huggingface")

let loading: Promise<FeatureExtractionPipeline> | null = null

function runtimeModel(): string {
  return onnxModelByName[config.embeddingModel] ?? config.embeddingModel
}

function extractor(): Promise<FeatureExtractionPipeline> {
  loading ??= pipeline("feature-extraction", runtimeModel()).catch((error: unknown) => {
    loading = null
    throw error
  })
  return loading
}

export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return []
  try {
    const model = await extractor()
    const output = await model(texts, { pooling: "mean", normalize: true })
    const width = config.embeddingDimensions
    const values = output.data
    if (values.length !== texts.length * width) {
      throw new DependencyError("The embedding dimensions do not match the vector store.")
    }
    const vectors: number[][] = []
    for (let index = 0; index < texts.length; index += 1) {
      const start = index * width
      vectors.push(Array.from(values.slice(start, start + width)))
    }
    return vectors
  } catch (error) {
    if (error instanceof DependencyError) throw error
    throw new DependencyError("The embedding model is unavailable.")
  }
}

export async function embedText(text: string): Promise<number[]> {
  const [vector] = await embedTexts([text])
  if (!vector) throw new DependencyError("The embedding model returned no vector.")
  return vector
}
