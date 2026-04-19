// Reexport the native module. On web, it will be resolved to NcnnDetectorModule.web.ts
// and on native platforms to NcnnDetectorModule.ts
export { default } from './src/NcnnDetectorModule';
export { default as NcnnDetectorView } from './src/NcnnDetectorView';
export * from  './src/NcnnDetector.types';
