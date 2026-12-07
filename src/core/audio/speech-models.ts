/**
 * Os modelos do Transcrever áudio, cada um numa revisão fixa do onnx-community. O build baixa estes arquivos do
 * Hugging Face e confere cada impressão digital (`scripts/model-build.ts`); o site os serve em `/modelos/<id>/`, e o
 * navegador guarda os que a transcrição usa depois que a pessoa aceita o tamanho. Quem não liga "Separar quem fala"
 * nem escolhe "Alta precisão" não baixa esses modelos.
 */

export interface ModelFile {
  /** Caminho dentro do modelo, igual ao do repositório de origem. */
  path: string
  bytes: number
  sha256: string
}

export interface ModelPack {
  /** Pasta em `/modelos/`: muda junto com a revisão, para nunca misturar arquivos de versões diferentes no cache. */
  id: string
  repo: string
  revision: string
  files: readonly ModelFile[]
}

/** O Whisper base (OpenAI, MIT), compactado em 8 bits: o padrão, que cabe no celular. */
export const WHISPER_BASE: ModelPack = {
  id: 'whisper-base-27a07b4b',
  repo: 'onnx-community/whisper-base',
  revision: '27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c',
  files: [
    { path: 'config.json', bytes: 2243, sha256: 'f4d0608f7d918166da7edb3e188de5ef1bfe70d9802e785d271fd88111e9cf4b' },
    { path: 'generation_config.json', bytes: 3832, sha256: '61070cf8de25b1e9256e8e102ded49d8d24a8369ed36ef84fdf21549e68125a0' },
    { path: 'preprocessor_config.json', bytes: 339, sha256: 'a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d' },
    { path: 'tokenizer.json', bytes: 2_480_466, sha256: '27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566' },
    { path: 'tokenizer_config.json', bytes: 282_682, sha256: '2e036e4dbacfdeb7242c7d4ec4149f4a16e86026048f94d1637e3a8ee9c6a573' },
    { path: 'onnx/encoder_model_quantized.onnx', bytes: 23_201_314, sha256: '5862993336bf33acd23736071aae2b32261d3b1b2f37780194460d4ef974dd46' },
    { path: 'onnx/decoder_model_merged_quantized.onnx', bytes: 53_693_315, sha256: 'fa3ef9902734ce5ae6f9ef2bdb2ba9a6c4b5785b09f4f420ce036573dc9d090b' },
  ],
}

/** O Whisper small, também em 8 bits: a "Alta precisão", escolhida pela pessoa (erra menos, é mais lento e mais pesado). */
export const WHISPER_SMALL: ModelPack = {
  id: 'whisper-small-36050c46',
  repo: 'onnx-community/whisper-small',
  revision: '36050c46d777d46dc4b5f43f6d90574fc38f8732',
  files: [
    { path: 'config.json', bytes: 2227, sha256: '457854d452f17661e197d74aee12b8e74fb75ba30ebfaa7426d0d61ea1e08a18' },
    { path: 'generation_config.json', bytes: 3893, sha256: 'f538b28220c6a6d6f1af1458d4141cacb4ef4963df3de98a19490440c412ddf0' },
    { path: 'preprocessor_config.json', bytes: 339, sha256: 'a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d' },
    { path: 'tokenizer.json', bytes: 2_480_466, sha256: '27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566' },
    { path: 'tokenizer_config.json', bytes: 282_683, sha256: '2a4c4281cf9f51ac6ccc406fdc711a087afe6530f671fa7b80953edc498275ce' },
    { path: 'onnx/encoder_model_quantized.onnx', bytes: 92_326_160, sha256: 'a43a83f3c5361cd591cfa7c36f14b43cf7cb22f47a415cc14a8d557be800fa92' },
    { path: 'onnx/decoder_model_merged_quantized.onnx', bytes: 156_750_845, sha256: 'ec07c3cbb64172c39791e26ee870a65ac22b458c36722bfe2776b3dbf741e0c9' },
  ],
}

/** O detector de fala Silero VAD (MIT): separa voz de música, barulho e silêncio. Sempre junto. */
export const SPEECH_DETECTOR: ModelPack = {
  id: 'silero-vad-e71cae96',
  repo: 'onnx-community/silero-vad',
  revision: 'e71cae966052b992a7eca6b17738916ce0eca4ec',
  files: [{ path: 'onnx/model.onnx', bytes: 2_243_022, sha256: 'a4a068cd6cf1ea8355b84327595838ca748ec29a25bc91fc82e6c299ccdc5808' }],
}

/** O pyannote segmentation 3.0 (MIT): quem fala em cada pedaço de 10 s. Só com "Separar quem fala". */
export const SPEAKER_SEGMENTATION: ModelPack = {
  id: 'pyannote-segmentation-733a93b6',
  repo: 'onnx-community/pyannote-segmentation-3.0',
  revision: '733a93b6473d019a773298e08cefa686894b1854',
  files: [
    { path: 'config.json', bytes: 408, sha256: '5a4c6bb4f49f1b47c9bd398aac78b8cd4a9f30a0ff91b5c2dc68d05e13e160cf' },
    { path: 'preprocessor_config.json', bytes: 158, sha256: 'dfc7d35a3895f8997eb94521e28b1921c03480a34fa9bcbb6bef1f1934f81480' },
    { path: 'onnx/model_quantized.onnx', bytes: 1_542_308, sha256: '93a3eb106923c9b76a7d8af07ac337dd24c2d0dcd20f1b6c55f21133e944d658' },
  ],
}

/** O WeSpeaker ResNet34 (CC BY 4.0, treinado pelo pyannote): a "impressão" de cada voz. Só com "Separar quem fala". */
export const SPEAKER_EMBEDDING: ModelPack = {
  id: 'wespeaker-resnet34-6a61a183',
  repo: 'onnx-community/wespeaker-voxceleb-resnet34-LM',
  revision: '6a61a1833ff2583aabeba044f5c8221f00b67ceb',
  files: [
    { path: 'config.json', bytes: 38, sha256: '4a65a1544d2085d7819632f130583d83f6815f49ef6c8ba6c8eb460bd4085041' },
    { path: 'preprocessor_config.json', bytes: 371, sha256: 'a81bbded0530b1bf5c3d395d2c5c7c266686e348be5989171290ace960f24ec2' },
    { path: 'onnx/model_quantized.onnx', bytes: 6_685_134, sha256: 'f73f647730ae440ae411c2241290f42ff5b2106dd3176c897fe6fbb1950d5393' },
  ],
}

export const MODEL_PACKS: readonly ModelPack[] = [WHISPER_BASE, WHISPER_SMALL, SPEECH_DETECTOR, SPEAKER_SEGMENTATION, SPEAKER_EMBEDDING]

export type TranscribePrecision = 'normal' | 'high'

/** O que cada transcrição precisa: um Whisper, o detector de fala e, para separar quem fala, os dois modelos de voz. */
export function packsFor({ precision, speakers }: { precision: TranscribePrecision; speakers: boolean }): ModelPack[] {
  return [precision === 'high' ? WHISPER_SMALL : WHISPER_BASE, SPEECH_DETECTOR, ...(speakers ? [SPEAKER_SEGMENTATION, SPEAKER_EMBEDDING] : [])]
}

/** Onde o site serve os modelos (fora de `/assets/`: nem a instalação do service worker nem o cache das versões os guardam). */
export const MODELS_PATH = '/modelos/'

export const modelFileUrl = (pack: ModelPack, path: string) => `${MODELS_PATH}${pack.id}/${path}`

export const packBytes = (pack: ModelPack) => pack.files.reduce((sum, file) => sum + file.bytes, 0)
