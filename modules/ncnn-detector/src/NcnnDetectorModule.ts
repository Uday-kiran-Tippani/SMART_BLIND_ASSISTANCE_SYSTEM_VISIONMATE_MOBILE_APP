import { NativeModule, requireNativeModule } from 'expo';

import { NcnnDetectorModuleEvents } from './NcnnDetector.types';

declare class NcnnDetectorModule extends NativeModule<NcnnDetectorModuleEvents> {
  PI: number;
  hello(): string;
  setValueAsync(value: string): Promise<void>;
}

// This call loads the native module object from the JSI.
export default requireNativeModule<NcnnDetectorModule>('NcnnDetector');
