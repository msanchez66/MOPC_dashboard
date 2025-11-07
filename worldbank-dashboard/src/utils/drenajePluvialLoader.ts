// Utility to load Drenaje Pluvial data from Excel file

export interface DrenajePluvialData {
  No: string;
  tipo: string;
  Año: number;
  'Limpieza y mantenimiento de puntos': number;
  'Imbornales Limpiados': number;
  'Parrillas Intervenidas': number;
  Alcantarillado: number;
  'Bote de sedimento': number;
  'Reparacion de conten': number;
  'Colocacion de tapas o levantamiento': number;
  'Losa de Imbornal': number;
  'Reconstruccion de acera': number;
  Cuneteo: number;
  'Ruta diaria': number;
  'Colocacion de parrillas': number;
  Region: string;
  Provincia: string;
  Municipio: string;
  'Inversion (RD$)': number;
}

export const loadDrenajePluvialFromPublic = async (): Promise<DrenajePluvialData[]> => {
  try {
    // Try to load from Excel file
    const response = await fetch('/DP-08200624_extract.xlsx');
    if (!response.ok) {
      console.warn('DP-08200624_extract.xlsx not found in public folder');
      return [];
    }
    
    const arrayBuffer = await response.arrayBuffer();
    const data = new Uint8Array(arrayBuffer);
    
    // Dynamic import of xlsx
    const XLSX = await import('xlsx');
    const workbook = XLSX.read(data, { type: 'array' });
    
    // Get first sheet
    const firstSheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[firstSheetName];
    const jsonData = XLSX.utils.sheet_to_json(worksheet);
    
    // Convert to DrenajePluvialData format
    const drenajeData: DrenajePluvialData[] = jsonData.map((row: any) => {
      return {
        No: String(row['No.'] || row.No || ''),
        tipo: String(row.tipo || ''),
        Año: parseInt(String(row.Año || '0'), 10),
        'Limpieza y mantenimiento de puntos': parseFloat(String(row['Limpieza y mantenimiento de puntos'] || '0').replace(',', '.')),
        'Imbornales Limpiados': parseFloat(String(row['Imbornales Limpiados'] || '0').replace(',', '.')),
        'Parrillas Intervenidas': parseFloat(String(row['Parrillas Intervenidas'] || '0').replace(',', '.')),
        Alcantarillado: parseFloat(String(row.Alcantarillado || '0').replace(',', '.')),
        'Bote de sedimento': parseFloat(String(row['Bote de sedimento'] || '0').replace(',', '.')),
        'Reparacion de conten': parseFloat(String(row['Reparacion de conten'] || '0').replace(',', '.')),
        'Colocacion de tapas o levantamiento': parseFloat(String(row['Colocacion de tapas o levantamiento'] || '0').replace(',', '.')),
        'Losa de Imbornal': parseFloat(String(row['Losa de Imbornal'] || '0').replace(',', '.')),
        'Reconstruccion de acera': parseFloat(String(row['Reconstruccion de acera'] || '0').replace(',', '.')),
        Cuneteo: parseFloat(String(row.Cuneteo || '0').replace(',', '.')),
        'Ruta diaria': parseFloat(String(row['Ruta diaria'] || '0').replace(',', '.')),
        'Colocacion de parrillas': parseFloat(String(row['Colocacion de parrillas'] || '0').replace(',', '.')),
        Region: String(row.Region || ''),
        Provincia: String(row.Provincia || ''),
        Municipio: String(row.Municipio || ''),
        'Inversion (RD$)': parseFloat(String(row['Inversion (RD$)'] || '0').replace(',', '.')),
      };
    }).filter((item: DrenajePluvialData) => {
      // Filter out invalid rows
      return item.Año >= 2020 && item.Año <= 2024;
    });
    
    return drenajeData;
  } catch (error) {
    console.error('Error loading Drenaje Pluvial data from public folder:', error);
    return [];
  }
};

