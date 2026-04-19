import { requireNativeView } from 'expo';
import * as React from 'react';

import { NcnnDetectorViewProps } from './NcnnDetector.types';

const NativeView: React.ComponentType<NcnnDetectorViewProps> =
  requireNativeView('NcnnDetector');

export default function NcnnDetectorView(props: NcnnDetectorViewProps) {
  return <NativeView {...props} />;
}
