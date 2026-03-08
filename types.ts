export interface ProcessedImage {
  id: string;
  originalName: string;
  dataUrl: string;
  relativePath: string;
}

export interface ProcessingStatus {
  total: number;
  current: number;
  fileName: string;
}
