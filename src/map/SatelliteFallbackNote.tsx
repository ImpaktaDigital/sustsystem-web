/** Aviso discreto sob o seletor Mapa/Satélite quando o satélite foi trocado pelo mapa por falta de foto. */
export function SatelliteFallbackNote() {
  return (
    <div className="map-imagery-note" role="status">
      Sem imagem de satélite neste zoom — exibindo o mapa
    </div>
  );
}
