// Types for Bridge data

export interface Bridge {
  Codigo: string; // Format: DNX-p-YYY
  Sector?: string;
  Avenida?: string;
  'Longitud (m)'?: number | string;
  Longitud?: number | string;
  Longitude: number;
  Latitude: number;
  'Tipo de Estructura'?: string;
  [key: string]: any; // For other columns in the Excel file
}

