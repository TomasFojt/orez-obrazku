
import React from 'react';
import { ImageProcessor } from './components/ImageProcessor';

function App() {
  return (
    <div className="min-h-screen bg-gray-900 text-gray-100 flex flex-col items-center p-4 sm:p-6 lg:p-8">
      <header className="w-full max-w-5xl text-center mb-8">
        <h1 className="text-4xl sm:text-5xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-purple-400 to-pink-600">
          Nástroj pro ořez a optimalizaci obrázků
        </h1>
        <p className="mt-4 text-lg text-gray-400">
          Nahrajte obrázky produktů, automaticky je ořízněte do formátu 1000x1000px a stáhněte si je zkomprimované pro web.
        </p>
      </header>
      <main className="w-full max-w-5xl">
        <ImageProcessor />
      </main>
      <footer className="w-full max-w-5xl text-center mt-12 text-gray-500">
        <p>&copy; 2024 Nástroj pro optimalizaci obrázků</p>
      </footer>
    </div>
  );
}

export default App;