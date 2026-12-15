import { useCallback, useEffect, useMemo, useRef } from 'react';

import { buildMapHtml, parseMapMessage, type LeafletMapProps, type MapCommand } from './map-html';

export function LeafletMap(props: LeafletMapProps) {
  const { routes, selectedRouteId, buses, myLocation, centerKey, focus, onStopPress, topInset, bottomInset, places, onPlacePress } =
    props;
  const frame = useRef<HTMLIFrameElement>(null);
  const lastCenterKey = useRef(0);
  const html = useMemo(
    () => buildMapHtml(routes, { topInset, bottomInset }),
    [routes, topInset, bottomInset],
  );

  const send = useCallback((cmd: MapCommand) => {
    frame.current?.contentWindow?.postMessage(JSON.stringify(cmd), '*');
  }, []);

  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (e.source !== frame.current?.contentWindow) return;
      const msg = parseMapMessage(e.data);
      if (msg) (msg.type === 'place' ? onPlacePress : onStopPress)(msg.id);
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [onStopPress, onPlacePress]);

  useEffect(() => {
    send({ type: 'select', routeId: selectedRouteId });
  }, [selectedRouteId, send]);

  useEffect(() => {
    send({ type: 'buses', buses });
  }, [buses, send]);

  useEffect(() => {
    send({ type: 'places', places });
  }, [places, send]);

  useEffect(() => {
    if (!myLocation) return;
    const center = centerKey !== lastCenterKey.current;
    lastCenterKey.current = centerKey;
    send({ type: 'me', position: myLocation, center });
  }, [myLocation, centerKey, send]);

  useEffect(() => {
    if (focus) send({ type: 'focus', position: focus });
  }, [focus, send]);

  return (
    <iframe
      ref={frame}
      title="Peta bis.in"
      srcDoc={html}
      style={{ border: 0, width: '100%', height: '100%', flex: 1 }}
      onLoad={() => {
        if (selectedRouteId) send({ type: 'select', routeId: selectedRouteId });
        send({ type: 'buses', buses });
        send({ type: 'places', places });
        if (myLocation) send({ type: 'me', position: myLocation, center: false });
        if (focus) send({ type: 'focus', position: focus });
      }}
    />
  );
}
