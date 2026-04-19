import { registerWebModule, NativeModule } from 'expo';

import { ChangeEventPayload } from './NcnnDetector.types';

type NcnnDetectorModuleEvents = {
  onChange: (params: ChangeEventPayload) => void;
}

class NcnnDetectorModule extends NativeModule<NcnnDetectorModuleEvents> {
  PI = Math.PI;
  async setValueAsync(value: string): Promise<void> {
    this.emit('onChange', { value });
  }
  hello() {
    return 'Hello world! 👋';
  }
};

export default registerWebModule(NcnnDetectorModule, 'NcnnDetectorModule');
