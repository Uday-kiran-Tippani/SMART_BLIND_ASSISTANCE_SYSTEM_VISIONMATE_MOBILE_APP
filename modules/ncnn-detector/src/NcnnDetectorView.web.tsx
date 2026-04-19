import * as React from 'react';

import { NcnnDetectorViewProps } from './NcnnDetector.types';

export default function NcnnDetectorView(props: NcnnDetectorViewProps) {
  return (
    <div>
      <iframe
        style={{ flex: 1 }}
        src={props.url}
        onLoad={() => props.onLoad({ nativeEvent: { url: props.url } })}
      />
    </div>
  );
}
