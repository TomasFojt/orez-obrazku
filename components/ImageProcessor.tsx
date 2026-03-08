
import React, { useState, useCallback, useEffect } from 'react';
import type { ProcessedImage, ProcessingStatus } from '../types';
import { UploadIcon } from './icons/UploadIcon';
import { DownloadIcon } from './icons/DownloadIcon';
import { Spinner } from './Spinner';
import JSZip from 'jszip';

type ResizeMode = 'crop' | 'fit';
type ProcessingItem = { file: File, path: string };

export const ImageProcessor: React.FC = () => {
  const [processedImages, setProcessedImages] = useState<ProcessedImage[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<ProcessingStatus | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [resizeMode, setResizeMode] = useState<ResizeMode>('fit');
  const [isZipping, setIsZipping] = useState<boolean>(false);

  useEffect(() => {
    const preventDefaults = (e: DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('dragover', preventDefaults, false);
    window.addEventListener('drop', preventDefaults, false);
    
    return () => {
      window.removeEventListener('dragover', preventDefaults);
      window.removeEventListener('drop', preventDefaults);
    };
  }, []);

  const fileToDataUrl = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = (error) => reject(error);
      reader.readAsDataURL(file);
    });
  };

  const resizeImage = (dataUrl: string, mode: ResizeMode): Promise<string> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const size = 1000;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');

        if (!ctx) {
          return reject(new Error('Could not get canvas context'));
        }

        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, size, size);

        const hRatio = size / img.width;
        const vRatio = size / img.height;
        const ratio = mode === 'crop' ? Math.max(hRatio, vRatio) : Math.min(hRatio, vRatio);

        const newWidth = img.width * ratio;
        const newHeight = img.height * ratio;

        const offsetX = (size - newWidth) / 2;
        const offsetY = (size - newHeight) / 2;

        ctx.drawImage(img, offsetX, offsetY, newWidth, newHeight);
        
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = (err) => reject(new Error('Nepodařilo se načíst obrázek. Může to být způsobeno omezeními CORS.'));
      img.src = dataUrl;
    });
  };
  
  const startProcessing = useCallback(async (items: ProcessingItem[]) => {
    if (!items || items.length === 0) return;

    setIsLoading(true);
    setError(null);
    setProcessedImages([]);
    const totalFiles = items.length;
    setStatus({ total: totalFiles, current: 0, fileName: '' });

    const newProcessedImages: ProcessedImage[] = [];

    for (let i = 0; i < items.length; i++) {
      const { file, path } = items[i];
      if (!file.type.startsWith('image/')) continue;

      setStatus({ total: totalFiles, current: i + 1, fileName: file.name });
      try {
        const dataUrl = await fileToDataUrl(file);
        const finalDataUrl = await resizeImage(dataUrl, resizeMode);
        
        newProcessedImages.push({
          id: `${file.name}-${Date.now()}`,
          originalName: file.name.replace(/\.[^/.]+$/, ""),
          dataUrl: finalDataUrl,
          relativePath: path,
        });

      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Neznámá chyba';
        setError(`Zpracování souboru ${file.name} selhalo: ${errorMessage}`);
        setIsLoading(false);
        setStatus(null);
        return;
      }
    }
    
    setProcessedImages(newProcessedImages);
    setIsLoading(false);
    setStatus(null);
  }, [resizeMode]);

  const processImageUrls = useCallback(async (urls: string[]) => {
    setIsLoading(true);
    setError(null);
    setProcessedImages([]);
    const totalUrls = urls.length;
    setStatus({ total: totalUrls, current: 0, fileName: '' });

    const newProcessedImages: ProcessedImage[] = [];

    for (let i = 0; i < totalUrls; i++) {
        const url = urls[i];
        const isDataUrl = url.startsWith('data:');
        const fileName = isDataUrl 
            ? `dragged-image-${i}.jpg`
            : url.substring(url.lastIndexOf('/') + 1).split('?')[0] || `web-image-${i}.jpg`;
        
        setStatus({ total: totalUrls, current: i + 1, fileName });

        try {
            let dataUrlToProcess = url;
            if (!isDataUrl) {
                const response = await fetch(url);
                if (!response.ok) throw new Error(`Načítání selhalo se stavem: ${response.status}`);
                
                const blob = await response.blob();
                if (!blob.type.startsWith('image/')) {
                    console.warn(`Přeskočen soubor, který není obrázek: ${url}`);
                    continue;
                }
                dataUrlToProcess = await new Promise<string>((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onload = () => resolve(reader.result as string);
                    reader.onerror = (error) => reject(error);
                    reader.readAsDataURL(blob);
                });
            }
            
            const finalDataUrl = await resizeImage(dataUrlToProcess, resizeMode);
            newProcessedImages.push({
                id: `${fileName}-${Date.now()}`,
                originalName: fileName.replace(/\.[^/.]+$/, ""),
                dataUrl: finalDataUrl,
                relativePath: fileName,
            });
        } catch (err) {
            const errorMessage = err instanceof Error ? err.message : 'Neznámá chyba';
            setError(`Zpracování obrázku z URL ${fileName} selhalo: ${errorMessage}. Ujistěte se, že cílový web neblokuje sdílení obrázků (CORS).`);
            setIsLoading(false);
            setStatus(null);
            return;
        }
    }
    setProcessedImages(newProcessedImages);
    setIsLoading(false);
    setStatus(null);
}, [resizeMode]);

  const handleZipFile = async (zipFile: File) => {
    setIsLoading(true);
    setError(null);
    setProcessedImages([]);
    setStatus({ total: 1, current: 1, fileName: `Rozbaluji ${zipFile.name}...` });

    try {
      const zip = await JSZip.loadAsync(zipFile);
      const imagePromises: Promise<ProcessingItem | null>[] = [];

      zip.forEach((relativePath, zipEntry) => {
        if (!zipEntry.dir) {
          const isImage = /\.(jpe?g|png|webp|gif)$/i.test(zipEntry.name);
          if (isImage) {
            const promise = async (): Promise<ProcessingItem | null> => {
              try {
                const blob = await zipEntry.async('blob');
                let mimeType = blob.type;
                if (!mimeType) {
                  const ext = zipEntry.name.split('.').pop()?.toLowerCase();
                  if (ext === 'jpg' || ext === 'jpeg') mimeType = 'image/jpeg';
                  else if (ext === 'png') mimeType = 'image/png';
                  else if (ext === 'webp') mimeType = 'image/webp';
                  else if (ext === 'gif') mimeType = 'image/gif';
                }

                if (mimeType && mimeType.startsWith('image/')) {
                    const file = new File([blob], zipEntry.name.split('/').pop() || zipEntry.name, { type: mimeType });
                    return { file, path: relativePath };
                }
                return null;
              } catch (e) {
                console.error(`Chyba při zpracování ${zipEntry.name} ze ZIPu`, e);
                return null;
              }
            };
            imagePromises.push(promise());
          }
        }
      });

      const results = await Promise.all(imagePromises);
      const items = results.filter((item): item is ProcessingItem => item !== null);

      if (items.length > 0) {
        await startProcessing(items);
      } else {
        setError('V ZIP souboru nebyly nalezeny žádné podporované obrázky.');
        setIsLoading(false);
        setStatus(null);
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Neznámá chyba';
      setError(`Nepodařilo se zpracovat ZIP soubor: ${errorMessage}`);
      setIsLoading(false);
      setStatus(null);
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    const firstFile = files[0];
    if (files.length === 1 && (firstFile.type.includes('zip') || firstFile.name.toLowerCase().endsWith('.zip'))) {
        handleZipFile(firstFile);
        return;
    }
    
    // FIX: Explicitly type `file` as `File` to resolve type inference issues with FileList.
    const items: ProcessingItem[] = Array.from(files)
        .filter((file: File) => file.type.startsWith('image/'))
        .map((file: File) => ({ file, path: file.name }));

    if (items.length > 0) {
        startProcessing(items);
    }
  };
  
  const downloadImage = (dataUrl: string, name: string) => {
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `${name}_1000x1000.jpg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const downloadAllAsZip = async () => {
    if (processedImages.length === 0) return;
    setIsZipping(true);
    setError(null);
    try {
        const zip = new JSZip();

        const dataURLtoBlob = (dataurl: string) => {
            const arr = dataurl.split(','), mimeMatch = arr[0].match(/:(.*?);/);
            if (!mimeMatch) throw new Error('Invalid data URL');
            const mime = mimeMatch[1];
            const bstr = atob(arr[1]);
            let n = bstr.length;
            const u8arr = new Uint8Array(n);
            while(n--) u8arr[n] = bstr.charCodeAt(n);
            return new Blob([u8arr], {type:mime});
        }
        
        for (const image of processedImages) {
            const blob = dataURLtoBlob(image.dataUrl);
            const originalPath = image.relativePath;
            const pathParts = originalPath.split('/');
            const originalFilenameWithExt = pathParts.pop() || 'image.jpg';
            const originalFilenameWithoutExt = originalFilenameWithExt.replace(/\.[^/.]+$/, "");
            const newFilename = `${originalFilenameWithoutExt}_1000x1000.jpg`;
            
            const newPath = [...pathParts, newFilename].join('/');
            zip.file(newPath, blob);
        }

        const content = await zip.generateAsync({ type: 'blob' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(content);
        link.download = 'upravene-obrazky.zip';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(link.href);

    } catch (err) {
      console.error("Error creating zip file:", err);
      const errorMessage = err instanceof Error ? err.message : 'Neznámá chyba';
      setError(`Nastala chyba při vytváření ZIP archivu: ${errorMessage}`);
    } finally {
      setIsZipping(false);
    }
  };
  
  const handleDragOver = useCallback((event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!isLoading) {
      setIsDragging(true);
    }
  }, [isLoading]);

  const handleDragLeave = useCallback((event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
  }, []);

  const traverseDirectory = async (entry: FileSystemDirectoryEntry): Promise<ProcessingItem[]> => {
    let files: ProcessingItem[] = [];
    const reader = entry.createReader();
  
    const readEntries = (): Promise<FileSystemEntry[]> => new Promise((resolve, reject) => reader.readEntries(resolve, reject));
  
    let entries: FileSystemEntry[] = [];
    let readResult: FileSystemEntry[];
    do {
      readResult = await readEntries();
      entries.push(...readResult);
    } while (readResult.length > 0);
  
    for (const subEntry of entries) {
      if (subEntry.isFile) {
        const file = await new Promise<File>((resolve, reject) => (subEntry as FileSystemFileEntry).file(resolve, reject));
        if (file.type.startsWith('image/')) {
          const relativePath = subEntry.fullPath.startsWith('/') ? subEntry.fullPath.substring(1) : subEntry.fullPath;
          files.push({ file, path: relativePath });
        }
      } else if (subEntry.isDirectory) {
        files.push(...await traverseDirectory(subEntry as FileSystemDirectoryEntry));
      }
    }
    return files;
  };

  const handleDrop = useCallback(async (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    if (isLoading) return;
    setError(null);

    const droppedFiles = event.dataTransfer.files;
    if (droppedFiles && droppedFiles.length === 1) {
        const file = droppedFiles[0];
        const isZip = file.type.includes('zip') || file.name.toLowerCase().endsWith('.zip');
        if (isZip) {
            await handleZipFile(file);
            return;
        }
    }
    
    const items = event.dataTransfer.items;
    // FIX: Cast item to `any` to access non-standard `webkitGetAsEntry` property.
    if (items && items.length > 0 && (items[0] as any).webkitGetAsEntry) {
        // FIX: Cast item to `any` to access non-standard `webkitGetAsEntry` property.
        const entryPromises = Array.from(items).map(item => (item as any).webkitGetAsEntry());
        
        const processEntry = async (entry: FileSystemEntry | null): Promise<ProcessingItem[]> => {
            if (!entry) return [];
            if (entry.isDirectory) {
                return await traverseDirectory(entry as FileSystemDirectoryEntry);
            } else if (entry.isFile) {
                const file = await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject));
                if (file.type.startsWith('image/')) {
                    return [{ file, path: file.name }];
                }
            }
            return [];
        };

        const settledEntries = await Promise.all(entryPromises.map(processEntry));
        const allFiles = settledEntries.flat();
        
        if (allFiles.length > 0) {
            startProcessing(allFiles);
            return;
        }
    }

    if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
      // FIX: Explicitly type `f` as `File` to resolve type inference issues.
      const files = Array.from(event.dataTransfer.files).filter((f: File) => f.type.startsWith('image/'));
      if (files.length > 0) {
          // FIX: Explicitly type `file` as `File` to resolve type inference issues.
          const items: ProcessingItem[] = files.map((file: File) => ({ file, path: file.name }));
          startProcessing(items);
          return;
      }
    }

    const html = event.dataTransfer.getData('text/html');
    const imageUrls: string[] = [];
    if (html) {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      doc.querySelectorAll('img').forEach(img => {
        if (img.src && (img.src.startsWith('http') || img.src.startsWith('data:'))) {
          imageUrls.push(img.src);
        }
      });
    }
    if (imageUrls.length === 0) {
      const url = event.dataTransfer.getData('text/uri-list') || event.dataTransfer.getData('text/plain');
      if (url && (url.startsWith('http') || url.startsWith('data:'))) imageUrls.push(url);
    }

    if (imageUrls.length > 0) {
      processImageUrls(imageUrls);
    } else {
      setError("Nepodařilo se extrahovat obrázky. Ujistěte se, že přetahujete soubory, složky, ZIP archivy nebo obrázky.");
    }
  }, [startProcessing, processImageUrls, isLoading]);

  const Uploader = () => {
    const uploaderClasses = `w-full p-8 border-2 border-dashed rounded-xl text-center transition-all duration-300 ${isDragging ? 'border-purple-400 bg-gray-800 scale-105' : 'border-gray-600 bg-gray-800/50 hover:border-purple-400 hover:bg-gray-800'}`;

    return (
      <div className={uploaderClasses}>
        <div className="flex flex-col items-center">
          <div className="mb-6">
            <span className="text-sm font-medium text-gray-300 mb-2 block">Režim úpravy velikosti:</span>
            <div className="relative flex w-full max-w-xs p-1 bg-gray-700 rounded-lg">
              <button
                onClick={() => setResizeMode('crop')}
                className={`w-1/2 rounded-md py-3 text-base font-medium leading-5 transition-colors ${resizeMode === 'crop' ? 'bg-purple-600 text-white shadow' : 'text-gray-300 hover:bg-white/[0.12]'}`}
              >
                Oříznout
              </button>
              <button
                onClick={() => setResizeMode('fit')}
                className={`w-1/2 rounded-md py-3 text-base font-medium leading-5 transition-colors ${resizeMode === 'fit' ? 'bg-purple-600 text-white shadow' : 'text-gray-300 hover:bg-white/[0.12]'}`}
              >
                Přizpůsobit
              </button>
            </div>
          </div>
          <label htmlFor="file-upload" className="cursor-pointer flex flex-col items-center">
            <UploadIcon className="w-16 h-16 text-gray-400 mb-4" />
            <span className="text-xl font-semibold text-gray-200">Klikněte pro nahrání souborů</span>
            <p className="text-gray-400 mt-2">nebo je sem přetáhněte (soubory, celé složky i ZIP archivy)</p>
            <p className="text-xs text-gray-500 mt-4">Podporovány jsou obrázky (PNG, JPG, WEBP, GIF atd.) a ZIP archivy.</p>
          </label>
        </div>
        <input id="file-upload" type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif,.zip" className="hidden" onChange={handleFileChange} />
      </div>
    );
  }

  const LoadingState = () => (
    <div className="w-full p-8 border-2 border-dashed border-gray-600 rounded-xl text-center bg-gray-800/50 flex flex-col items-center justify-center min-h-[300px]">
      <Spinner />
      <p className="text-xl font-semibold text-gray-200 mt-4">Zpracovávám...</p>
      {status && (
        <p className="text-gray-400 mt-2">
          {status.total > 1 ? `Obrázek ${status.current} z ${status.total}: ` : ''}{status.fileName}
        </p>
      )}
    </div>
  );
  
  const ResultGallery = () => (
    <div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {processedImages.map((image) => (
                <div key={image.id} 
                    className="relative aspect-square bg-gray-800 rounded-lg overflow-hidden group cursor-pointer shadow-lg"
                    onClick={() => downloadImage(image.dataUrl, image.originalName)}
                    role="button"
                    tabIndex={0}
                    aria-label={`Stáhnout obrázek ${image.originalName}`}
                    onKeyPress={(e) => { if(e.key === 'Enter') downloadImage(image.dataUrl, image.originalName) }}
                >
                    <img src={image.dataUrl} alt={`Zpracovaný obrázek ${image.originalName}`} className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-black/70 flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-300 p-2 text-center">
                        <DownloadIcon className="w-10 h-10 text-white mb-2" />
                        <span className="text-white font-bold">Stáhnout</span>
                        <p className="text-xs text-gray-300 mt-1 truncate w-full">{image.originalName}_1000x1000.jpg</p>
                    </div>
                </div>
            ))}
        </div>
        <div className="text-center mt-8 flex flex-col sm:flex-row justify-center items-center gap-4">
            <button
                onClick={downloadAllAsZip}
                disabled={isZipping}
                className="w-full sm:w-auto bg-green-600 text-white font-bold py-3 px-8 rounded-lg hover:bg-green-700 transition-colors disabled:bg-gray-500 disabled:cursor-not-allowed flex items-center justify-center"
            >
                {isZipping ? <><Spinner /> Vytvářím ZIP...</> : 'Stáhnout vše (ZIP)'}
            </button>
            <button
                onClick={() => setProcessedImages([])}
                className="w-full sm:w-auto bg-purple-600 text-white font-bold py-3 px-8 rounded-lg hover:bg-purple-700 transition-colors"
            >
                Nahrát další
            </button>
        </div>
    </div>
  );

  return (
    <div 
      className={`w-full bg-gray-800/30 rounded-2xl p-4 sm:p-8 shadow-2xl relative transition-all duration-300 ${isDragging && !isLoading ? 'ring-4 ring-purple-500 ring-offset-4 ring-offset-gray-900' : ''}`}
      onDragOver={handleDragOver}
      onDragEnter={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {isLoading ? <LoadingState /> : 
        processedImages.length > 0 ? <ResultGallery /> : <Uploader />
      }
      {error && <p className="text-red-400 mt-4 text-center">{error}</p>}
      
      {isDragging && !isLoading && processedImages.length > 0 && (
        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center rounded-2xl border-4 border-dashed border-purple-400 bg-gray-900/80 p-4 text-center backdrop-blur-sm">
          <UploadIcon className="w-20 h-20 text-purple-300 mb-4" />
          <p className="text-2xl font-bold text-white">Chcete nahrát nové obrázky?</p>
          <p className="text-gray-300 mt-2">Stávající sada bude nahrazena.</p>
        </div>
      )}
    </div>
  );
};
