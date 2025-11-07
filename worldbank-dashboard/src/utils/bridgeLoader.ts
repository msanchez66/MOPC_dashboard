// Utility to load bridge data from Excel file

// Note: Using dynamic import for xlsx to avoid compilation issues
import { Bridge } from '../types/Bridge';

export const loadBridgesFromExcel = async (file: File): Promise<Bridge[]> => {
  return new Promise(async (resolve, reject) => {
    try {
      // Dynamic import of xlsx
      const XLSX = await import('xlsx');
      const reader = new FileReader();
      
      reader.onload = (e) => {
        try {
          const data = new Uint8Array(e.target?.result as ArrayBuffer);
          const workbook = XLSX.read(data, { type: 'array' });
          
          // Get first sheet
          const firstSheetName = workbook.SheetNames[0];
          const worksheet = workbook.Sheets[firstSheetName];
          const jsonData = XLSX.utils.sheet_to_json(worksheet);
          
          // Convert to Bridge format
          const bridges: Bridge[] = jsonData.map((row: any, index: number) => {
            // Handle different possible column names and parse numbers correctly
            const longitude = parseFloat(String(row.Longitude || row.longitude || row.LONGITUDE || '0').replace(',', '.'));
            const latitude = parseFloat(String(row.Latitude || row.latitude || row.LATITUDE || '0').replace(',', '.'));
            const longitud = parseFloat(String(row['Longitud (m)'] || row.Longitud || row['Longitud'] || '0').replace(',', '.'));
            
            return {
              Codigo: row.Codigo || row.Código || row.CODIGO || `DNX-p-${String(index + 1).padStart(3, '0')}`,
              Sector: row.Sector || row.SECTOR || '',
              Avenida: row.Avenida || row.AVENIDA || '',
              'Longitud (m)': isNaN(longitud) ? 0 : longitud,
              Longitud: isNaN(longitud) ? 0 : longitud,
              Longitude: isNaN(longitude) ? 0 : longitude,
              Latitude: isNaN(latitude) ? 0 : latitude,
              'Tipo de Estructura': row['Tipo de Estructura'] || row['Tipo de estructura'] || row['TIPO DE ESTRUCTURA'] || '',
              ...row // Include all other columns
            };
          }).filter((bridge: Bridge) => {
            // Filter out bridges with invalid coordinates
            return !isNaN(bridge.Longitude) && !isNaN(bridge.Latitude) && 
                   bridge.Longitude !== 0 && bridge.Latitude !== 0;
          });
          
          resolve(bridges);
        } catch (error) {
          reject(error);
        }
      };
      
      reader.onerror = reject;
      reader.readAsArrayBuffer(file);
    } catch (error) {
      reject(error);
    }
  });
};

// Load from public folder (for development)
export const loadBridgesFromPublic = async (): Promise<Bridge[]> => {
  try {
    // Try to load from CSV file first (faster)
    let csvResponse = await fetch('/DNX_Ptes.csv');
    if (csvResponse.ok) {
      const csvText = await csvResponse.text();
      const lines = csvText.split('\n').filter(line => line.trim() !== '');
      if (lines.length > 1) {
        // Simple CSV parser that handles quoted fields
        const parseCSVLine = (line: string): string[] => {
          const result: string[] = [];
          let current = '';
          let inQuotes = false;
          
          for (let i = 0; i < line.length; i++) {
            const char = line[i];
            if (char === '"') {
              inQuotes = !inQuotes;
            } else if (char === ',' && !inQuotes) {
              result.push(current.trim());
              current = '';
            } else {
              current += char;
            }
          }
          result.push(current.trim());
          return result;
        };
        
        // Parse CSV header
        const headers = parseCSVLine(lines[0]).map(h => h.replace(/^"|"$/g, ''));
        
        // Parse CSV rows
        const bridges: Bridge[] = [];
        for (let i = 1; i < lines.length; i++) {
          const values = parseCSVLine(lines[i]).map(v => v.replace(/^"|"$/g, ''));
          const row: any = {};
          headers.forEach((header, index) => {
            row[header] = values[index] || '';
          });
          
          const longitude = parseFloat(String(row.Longitude || row.longitude || row.LONGITUDE || '0').replace(',', '.'));
          const latitude = parseFloat(String(row.Latitude || row.latitude || row.LATITUDE || '0').replace(',', '.'));
          const longitud = parseFloat(String(row['Longitud (m)'] || row.Longitud || row['Longitud'] || '0').replace(',', '.'));
          
          if (!isNaN(longitude) && !isNaN(latitude) && longitude !== 0 && latitude !== 0) {
            bridges.push({
              Codigo: row.Codigo || row.Código || row.CODIGO || `DNX-p-${String(bridges.length + 1).padStart(3, '0')}`,
              Sector: row.Sector || row.SECTOR || '',
              Avenida: row.Avenida || row.AVENIDA || '',
              'Longitud (m)': isNaN(longitud) ? 0 : longitud,
              Longitud: isNaN(longitud) ? 0 : longitud,
              Longitude: isNaN(longitude) ? 0 : longitude,
              Latitude: isNaN(latitude) ? 0 : latitude,
              'Tipo de Estructura': row['Tipo de Estructura'] || row['Tipo de estructura'] || row['TIPO DE ESTRUCTURA'] || '',
              ...row
            });
          }
        }
        return bridges;
      }
    }
    
    // Fallback to Excel file if CSV not found
    const response = await fetch('/DNX_Ptes.xlsx');
    if (!response.ok) {
      console.warn('DNX_Ptes.xlsx or DNX_Ptes.csv not found in public folder');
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
    
    // Convert to Bridge format
    const bridges: Bridge[] = jsonData.map((row: any, index: number) => {
      // Handle different possible column names
      const longitude = parseFloat(String(row.Longitude || row.longitude || row.LONGITUDE || '0').replace(',', '.'));
      const latitude = parseFloat(String(row.Latitude || row.latitude || row.LATITUDE || '0').replace(',', '.'));
      const longitud = parseFloat(String(row['Longitud (m)'] || row.Longitud || row['Longitud'] || '0').replace(',', '.'));
      
      return {
        Codigo: row.Codigo || row.Código || row.CODIGO || `DNX-p-${String(index + 1).padStart(3, '0')}`,
        Sector: row.Sector || row.SECTOR || '',
        Avenida: row.Avenida || row.AVENIDA || '',
        'Longitud (m)': isNaN(longitud) ? 0 : longitud,
        Longitud: isNaN(longitud) ? 0 : longitud,
        Longitude: isNaN(longitude) ? 0 : longitude,
        Latitude: isNaN(latitude) ? 0 : latitude,
        'Tipo de Estructura': row['Tipo de Estructura'] || row['Tipo de estructura'] || row['TIPO DE ESTRUCTURA'] || '',
        ...row // Include all other columns
      };
    }).filter((bridge: Bridge) => {
      // Filter out bridges with invalid coordinates
      return !isNaN(bridge.Longitude) && !isNaN(bridge.Latitude) && 
             bridge.Longitude !== 0 && bridge.Latitude !== 0;
    });
    
    return bridges;
  } catch (error) {
    console.error('Error loading bridges from public folder:', error);
    return [];
  }
};

