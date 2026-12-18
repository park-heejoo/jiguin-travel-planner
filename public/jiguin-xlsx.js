// Full-trip workbook created on the device. No formulas or external libraries.
(() => {
  'use strict';
  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const sheetNS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const relNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const encoder = new TextEncoder();
  function text(value) {
    return String(value ?? '').replace(/\r\n?/g, '\n')
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g, '')
      .replace(/_(?=x[0-9a-f]{4}_)/gi, '_x005F_')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // XLSX is a ZIP of small XML parts. Store each part directly for synchronous downloads.
  const crcTable = Uint32Array.from({length:256}, (_,n) => {
    for (let i=0; i<8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
    return n;
  });
  function zip(files) {
    const data = [], directory = [];
    let offset = 0, centralSize = 0;
    // Little-endian ZIP fields. The entry names are all ASCII.
    function header(size) {
      const bytes = new Uint8Array(size), view = new DataView(bytes.buffer);
      return {bytes, u16:(i,v)=>view.setUint16(i,v,true), u32:(i,v)=>view.setUint32(i,v,true)};
    }
    const entries = Object.entries(files);
    for (const [path,source] of entries) {
      const name = encoder.encode(path), content = encoder.encode(xml + source);
      let crc = -1;
      for (const b of content) crc = (crc >>> 8) ^ crcTable[(crc ^ b) & 255];
      const local = header(30);
      local.u32(0,0x04034b50); local.u16(4,20); local.u16(12,33); // 1980-01-01
      local.u32(14,~crc); local.u32(18,content.length); local.u32(22,content.length);
      local.u16(26,name.length);
      const central = header(46);
      central.u32(0,0x02014b50); central.u16(4,20);
      central.bytes.set(local.bytes.subarray(4),6); central.u32(42,offset);
      data.push(local.bytes,name,content);
      directory.push(central.bytes,name);
      offset += local.bytes.length + name.length + content.length;
      centralSize += central.bytes.length + name.length;
    }
    const end = header(22);
    end.u32(0,0x06054b50); end.u16(8,entries.length); end.u16(10,entries.length);
    end.u32(12,centralSize); end.u32(16,offset);
    return new Blob([...data,...directory,end.bytes], {type:mime+'sheet'});
  }

  const font = (sz,color,attrs='') => '<font>'+attrs+'<sz val="'+sz+'"/><color rgb="FF'+color+'"/><name val="맑은 고딕"/></font>';
  const solid = color => '<fill><patternFill patternType="solid"><fgColor rgb="FF'+color+'"/><bgColor indexed="64"/></patternFill></fill>';
  const xf = (fontId,fillId,align='left',num=0) =>
    `<xf numFmtId="${num}" fontId="${fontId}" fillId="${fillId}" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="${align}" vertical="center" wrapText="1" indent="${align==='left'?1:0}"/></xf>`;
  // Keep dates, day numbers, headcounts and clock times sortable as numbers.
  const numberFormats = ['hh:mm','0"일차"','[$-0412]yyyy.mm.dd (ddd)','0"명"','hh:mm:ss.000'];
  const rowStyles = fill => [
    xf(0,fill),xf(3,fill,'center'),xf(4,fill),xf(4,fill,'center',164),xf(5,fill,'center'),
    xf(3,fill,'center',165),xf(0,fill,'center',166),xf(0,fill,'center',167),xf(0,fill,'center',168)
  ];
  const bandSize=rowStyles(0).length;
  const styles = `<styleSheet xmlns="${sheetNS}">
    <numFmts count="${numberFormats.length}">${numberFormats.map((fmt,i)=>`<numFmt numFmtId="${164+i}" formatCode="${text(fmt)}"/>`).join('')}</numFmts>
    <fonts count="6">${font(10,'263D35')+font(16,'FFFFFF','<b/>')+font(10,'496659')+font(10,'165D42','<b/>')+font(11,'19382A','<b/>')+font(10,'08784D','<u/>')}</fonts>
    <fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${['0A6948','DDF1E7','F2F8F5'].map(solid).join('')}</fills>
    <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
    <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
    <cellXfs count="${4+2*bandSize}"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>${xf(1,2)+xf(2,4)+xf(3,3,'center')}
      ${[0,4].flatMap(rowStyles).join('')}
    </cellXfs>
    <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
  </styleSheet>`;
  function relationships(entries) {
    return '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+
      entries.map(([type,target],i)=>`<Relationship Id="rId${i+1}" Type="${relNS}/${type}" Target="${text(target)}"${type==='hyperlink'?' TargetMode="External"':''}/>`).join('')+'</Relationships>';
  }
  // Preserve each venue's wall clock. Never derive durations across time zones.
  function time(value) {
    const m = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d(?:\.\d{1,3})?))?$/.exec(value);
    return m ? (+m[1]*3600 + +m[2]*60 + Number(m[3]||0))/86400 : String(value ?? '');
  }
  const lines = (...items) => items.filter(Boolean).join('\n');
  const joined = (...items) => [...new Set(items.filter(Boolean))].join(' · ');
  function mapLink(p) {
    const xy = p.xy;
    if (!Array.isArray(xy) || xy.length!==2 || !xy.every(Number.isFinite) || Math.abs(xy[0])>90 || Math.abs(xy[1])>180) return '';
    return googlePlaceURL(p.googleRef,xy);
  }
  function reservations(trip,calendar,kind) {
    return [...trip.bookings].sort((a,b)=>a.day-b.day || (a.at||'99:99').localeCompare(b.at||'99:99')).map(b=>{
      const last=b.until??b.day, stay=b.kind==='stay';
      const name=[b.from,b.to].filter(Boolean).join(' → ');
      const detail=[b.subfrom,b.subto].filter(Boolean).join(' → ');
      const extras=joined(stay&&(last===b.day?'당일 이용':(last-b.day)+'박'),b.example&&'예약 예시');
      const endDate=stay||b.end||last!==b.day?calendar[last].serial:'';
      return [b.day+1,calendar[b.day].serial,time(b.at),endDate,time(b.end),kind[b.kind]?.[0]||'기타',
        name,b.kind==='flight'?b.flightNumber||'':'',lines(detail,extras),b.guests?Number(b.guests):'',b.seat,b.info];
    });
  }

  // Split exceptionally long notes into adjacent cells rather than clipping them
  // at Excel's maximum row height. Keep manual line breaks in the original text.
  function chunks(value,width) {
    if (typeof value === 'number') return [{value,count:1}];
    const out=[], capacity=Math.max(4,Math.floor(width*.86)-2);
    let part='', used=0, count=1;
    for(const ch of String(value??'').replace(/\r\n?/g,'\n')) {
      const unit = ch==='\t' ? 4 : ch.charCodeAt(0)>255 ? 2 : 1;
      if(ch==='\n' || used+unit>capacity) {
        if(count===18) {out.push({value:part,count});part='';count=1}
        else count++;
        used=0;
      }
      if(ch!=='\n') used+=unit;
      part+=ch;
    }
    out.push({value:part,count});
    return out;
  }

  function worksheet(files,index,config) {
    const {widths,columns,title,subtitle,rows,empty,formats}=config;
    const last=String.fromCharCode(64+widths.length);
    const body=[], merges=[], external=[], links=[];
    function cell(column,value,style) {
      const ref=String.fromCharCode(65+column)+(body.length+1);
      const open=`<c r="${ref}" s="${style}"`;
      if(value==='' || value==null) return open+'/>';
      if(typeof value==='number' && Number.isFinite(value))return open+'><v>'+value+'</v></c>';
      return open+' t="inlineStr"><is><t xml:space="preserve">'+text(value)+'</t></is></c>';
    }
    function row(cells,height) {
      body.push(`<row r="${body.length+1}" ht="${height}" customHeight="1">${cells}</row>`);
    }
    function banner(label,style,height) {
      const n=body.length+1;
      merges.push(`<mergeCell ref="A${n}:${last}${n}"/>`);
      row(columns.map((_,i)=>cell(i,i?'':label,style)).join(''),height);
    }
    banner(title,1,Array.from(title).length>46?64:42);
    banner(subtitle,2,29);
    row(columns.map((header,i)=>cell(i,header,3)).join(''),27);
    if (!rows.length) banner(empty,2,40);
    rows.forEach(record=>{
      // All stops within a day share a color, including wrapped memo rows.
      const base=4+bandSize*((record[0]-1)%2);
      const parts=record.map((v,c)=>{
        if (formats[c]===4 && v) {
          external.push(['hyperlink',v]);
          links.push(`<hyperlink ref="${String.fromCharCode(65+c)}${body.length+1}" r:id="rId${external.length}"/>`);
          v='열기';
        }
        return chunks(v,widths[c]);
      });
      const n=Math.max(...parts.map(p=>p.length));
      for(let j=0;j<n;j++) {
        const height=12+18*Math.max(...parts.map(p=>p[j]?.count||1));
        row(parts.map((p,c)=>{
          const val=p[j]?.value??(c<2?record[c]:'');
          const precise=formats[c]===3 && typeof val==='number' && Math.abs(val*1440-Math.round(val*1440))>1e-7;
          return cell(c,val,base+(precise?8:formats[c]));
        }).join(''),Math.max(38,height));
      }
    });
    const file='sheet'+index+'.xml';
    if(external.length) files['xl/worksheets/_rels/'+file+'.rels']=relationships(external);
    files['xl/worksheets/'+file]=`<worksheet xmlns="${sheetNS}" xmlns:r="${relNS}">
      <sheetPr><tabColor rgb="${index===1?'FF07864E':'FF4B927E'}"/><pageSetUpPr fitToPage="1"/></sheetPr>
      <dimension ref="A1:${last}${body.length}"/>
      <sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A4" sqref="A4"/></sheetView></sheetViews>
      <sheetFormatPr defaultRowHeight="18"/>
      <cols>${widths.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join('')}</cols>
      <sheetData>${body.join('')}</sheetData>
      ${rows.length?`<autoFilter ref="A3:${last}${body.length}"/>`:''}
      <mergeCells count="${merges.length}">${merges.join('')}</mergeCells>
      ${links.length?'<hyperlinks>'+links.join('')+'</hyperlinks>':''}
      <printOptions horizontalCentered="1"/>
      <pageMargins left="0.3" right="0.3" top="0.45" bottom="0.5" header="0.18" footer="0.23"/>
      <pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
      <headerFooter><oddFooter>&amp;L지구인&amp;R&amp;P / &amp;N</oddFooter></headerFooter>
    </worksheet>`;
  }

  window.makeTripWorkbook = ({trip,place,tripCity,date,kind}) => {
    const city=tripCity(trip), n=trip.days.length;
    const start=Date.parse(trip.start+'T00:00:00Z');
    const calendar=trip.days.map((_,i)=>{
      const stamp=start+i*86400000, year=new Date(stamp).getUTCFullYear();
      const label=year+'. '+date(trip,i,true);
      // Excel reserves serial number 60 for a fictitious 1900-02-29.
      const serial=year<1900||year>9999?label:stamp/86400000+25569-(stamp<Date.UTC(1900,2,1)?1:0);
      return {label,serial};
    });
    const period=n===1?calendar[0].label:calendar[0].label+' – '+calendar[n-1].label;
    const subtitle=joined(period,n===1?'당일':(n-1)+'박 '+n+'일');
    const files={
      '[Content_Types].xml':`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
        <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
        <Default Extension="xml" ContentType="application/xml"/>
        <Override PartName="/xl/workbook.xml" ContentType="${mime}sheet.main+xml"/>
        <Override PartName="/xl/styles.xml" ContentType="${mime}styles+xml"/>
        <Override PartName="/xl/worksheets/sheet1.xml" ContentType="${mime}worksheet+xml"/>
        <Override PartName="/xl/worksheets/sheet2.xml" ContentType="${mime}worksheet+xml"/>
      </Types>`,
      '_rels/.rels':relationships([['officeDocument','xl/workbook.xml']]),
      'xl/_rels/workbook.xml.rels':relationships([['worksheet','worksheets/sheet1.xml'],['worksheet','worksheets/sheet2.xml'],['styles','styles.xml']]),
      'xl/workbook.xml':`<workbook xmlns="${sheetNS}" xmlns:r="${relNS}"><bookViews><workbookView activeTab="0"/></bookViews>
        <sheets><sheet name="전체 일정" sheetId="1" r:id="rId1"/><sheet name="전체 예약" sheetId="2" r:id="rId2"/></sheets>
        <definedNames><definedName name="_xlnm.Print_Titles" localSheetId="0">'전체 일정'!$1:$3</definedName><definedName name="_xlnm.Print_Titles" localSheetId="1">'전체 예약'!$1:$3</definedName></definedNames>
      </workbook>`,
      'xl/styles.xml':styles
    };
    const total=trip.days.reduce((count,d)=>count+d.stops.length,0);
    const precise=trip.days.some(d=>d.stops.some(s=>s[1]?.length>5));
    const clockWidth=trip.bookings.some(b=>b.at?.length>5||b.end?.length>5)?16:11;
    worksheet(files,1,{
      title:city+'    ·    전체 일정',subtitle:joined(subtitle,'방문 장소 '+total+'곳'),
      widths:[10,22,9,precise?16:11,27,26,20,34,10],formats:[5,6,1,3,2,0,0,0,4],
      columns:['일차','날짜','순서','시각','장소','현지 이름 · 주소','도시 · 분류','메모','지도'],
      rows:trip.days.flatMap((d,i)=>{
        const prefix=[i+1,calendar[i].serial];
        const title=d.title===(i+1)+'일차 일정'?'':d.title;
        if(!d.stops.length)return [[...prefix,'','','등록한 장소 없음','',d.city,title,'']];
        // Preserve the route's saved order, including stops with no fixed time.
        return d.stops.map(([id,at],j)=>{
          const p=place(id)||{};
          return [...prefix,j+1,time(at),p.name,lines(p.cn,p.address||p.addr),
            lines(p.city||d.city,joined(p.category,p.tag)),p.note,mapLink(p)];
        });
      }),
      empty:'등록한 장소가 없어요.'
    });
    worksheet(files,2,{
      title:city+'    ·    전체 예약',subtitle:joined(subtitle,'예약 '+trip.bookings.length+'건','항공편은 현지 시각 기준'),
      widths:[10,22,clockWidth,22,clockWidth,14,27,13,23,9,13,28],formats:[5,6,3,6,3,1,2,1,0,7,0,0],
      columns:['일차','시작일','시작','종료일','종료','종류','예약명 · 이동 구간','편명','상세 정보','인원','좌석','메모'],
      rows:reservations(trip,calendar,kind),
      empty:'이 여행에 등록한 예약이 없어요.'
    });
    return zip(files);
  };
})();
