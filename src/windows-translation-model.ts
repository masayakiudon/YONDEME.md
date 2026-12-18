// Apache-2.0 model: https://huggingface.co/Kadonox/opus-tatoeba-en-ja-onnx
// Derived from Helsinki-NLP/opus-tatoeba-en-ja; quantized ONNX export.
export const modelId = 'Kadonox/opus-tatoeba-en-ja-onnx';
export const revision = '225fd3c2970d899c05b4ddde2fdeda2ffdc8a69e';
export const modelCacheName = 'yomu-translation-en-ja-' + revision;
export const modelHost = 'https://huggingface.co';
export const modelFiles = [
  ['config.json', 1086, '216181f6bb3caf782b1e9e5a737268164a7c71622f760609fcb2dd42c06eac23'],
  ['generation_config.json', 288, '93d7b54a8e68dc6594c759a1d5096bf8027a6d3027a177595ecbdd09661584c4'],
  ['tokenizer.json', 6467201, '4fb4e062c49acf2dbb3fa60eee0e8fc133a9a06183aad9e71a90725c2493ec66'],
  ['tokenizer_config.json', 818, 'c28fdff6b858f9e893a9bf4c696f3889f400ee59b943d520b9a6ad530e321213'],
  ['onnx/encoder_model_quantized.onnx', 52875078, 'c212d5d3fd86f01c8d3ff58bdb5675483664721bdb688a711eb444f1cabd93d2'],
  ['onnx/decoder_model_merged_quantized.onnx', 193290224, '906fa187a520ee2189af5da0104bb09d6e3806b00c30655f278d5ae1503708d7'],
] as const;
export const modelFilesSize = modelFiles.reduce((sum, [, size]) => sum + size, 0);
export const modelURL = (file: string) => `${modelHost}/${modelId}/resolve/${revision}/${file}`;
