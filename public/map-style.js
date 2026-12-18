// Styles for the OpenMapTiles layers served by OpenFreeMap.
function travelMapStyle() {
  const {PolygonSymbolizer, LineSymbolizer, CenteredTextSymbolizer, LineLabelSymbolizer} = protomapsL;
  const classes = (...items) => (_, feature) => items.includes(feature.props.class);
  const area = (dataLayer, fill, filter, minzoom = 0) => ({
    dataLayer, filter, minzoom, symbolizer: new PolygonSymbolizer({fill})
  });
  const stroke = (dataLayer, color, width, filter, minzoom = 0) => ({
    dataLayer, filter, minzoom, symbolizer: new LineSymbolizer({color, width, lineCap:'round', lineJoin:'round'})
  });
  const widthAt = (stops) => protomapsL.linear(stops);
  const major = classes('motorway', 'trunk', 'primary');
  const secondary = classes('secondary', 'tertiary');
  const minor = classes('minor', 'service', 'residential', 'living_street', 'unclassified');
  const paintRules = [
    area('landuse', '#eeeade', classes('residential','commercial','retail','industrial')),
    area('landcover', '#dcf2d9', classes('grass','farmland','meadow','scrub')),
    area('park', '#d5f1dc'),
    area('landcover', '#c8ebd3', classes('wood','forest')),
    area('landuse', '#cef0d9', classes('park','recreation_ground','grass','cemetery','village_green')),
    area('landcover', '#f8e9c8', classes('sand','beach')),
    area('water', '#91d9e8'),
    stroke('waterway', '#91d9e8', widthAt([[8,.55],[13,1.5],[17,4]]), undefined, 8),
    area('building', '#dfddd2', undefined, 15),
    stroke('boundary', '#b6b4bf', .9, (_, f) => Number(f.props.admin_level) <= 4),
    stroke('transportation', '#dce0df', widthAt([[12,.55],[15,1.0],[18,2]]), classes('path','track'), 12),
    stroke('transportation', '#d2d7db', widthAt([[10,.55],[13,1.4],[16,3.8],[19,9]]), minor, 10),
    stroke('transportation', '#fffdf9', widthAt([[13,.65],[16,2.5],[19,7]]), minor, 13),
    stroke('transportation', '#b9c3d2', widthAt([[7,.5],[12,1.8],[15,3.5],[19,10]]), secondary, 7),
    stroke('transportation', '#f4f3ee', widthAt([[11,.7],[15,2.1],[19,7.5]]), secondary, 11),
    stroke('transportation', '#8f9fb6', widthAt([[5,.5],[9,1.2],[13,2.4],[16,4.8],[19,12]]), major, 5),
    stroke('transportation', '#b8c7d8', widthAt([[8,.55],[13,1.25],[16,3.2],[19,9.5]]), major, 8),
    stroke('transportation', '#b8b2ba', widthAt([[11,.5],[16,1.2]]), classes('rail','transit'), 11),
  ];
  const textOptions = {
    labelProps:['name:ko','name_ko','name','name:en'],
    fontFamily:'SUIT, Trip, system-ui, sans-serif', stroke:'#fffdf8', width:2
  };
  function placeLabel(filter, minzoom, maxzoom, size, weight, color) {
    return {dataLayer:'place', filter, minzoom, maxzoom,
      sort:(a,b)=>(a.rank || 99)-(b.rank || 99),
      symbolizer:new CenteredTextSymbolizer({...textOptions,fontSize:size,fontWeight:weight, fill:color})};
  }
  const labelRules = [
    placeLabel(classes('country'),1,7,16,700,'#39495a'),
    placeLabel(classes('city'),5,15,16,670,'#384754'),
    placeLabel(classes('state','province'),4,8,12,580,'#596576'),
    placeLabel(classes('town','suburb','borough'),9,17,13,630,'#52606a'),
    placeLabel(classes('neighbourhood','quarter','village','hamlet'),12,19,12,550,'#617079'),
    {dataLayer:'water_name', minzoom:6, filter:(_,f)=>f.geomType===1,
      symbolizer:new CenteredTextSymbolizer({...textOptions, fontSize:12, fill:'#31768a', stroke:'#b6e7ee', width:1.3})},
    {dataLayer:'transportation_name', minzoom:13,filter:classes('motorway','trunk','primary','secondary','tertiary','minor'),
      symbolizer:new LineLabelSymbolizer({...textOptions,fontSize:11,fill:'#657180',width:1.7,repeatDistance:340})}
  ];
  return {backgroundColor:'#f6f2e8',paintRules,labelRules};
}
