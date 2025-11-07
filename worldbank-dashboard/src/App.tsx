import React, { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import './App.css';
import MapComponent from './components/MapComponent';
import Sidebar from './components/Sidebar';
import CumulativeChart from './components/CumulativeChart';
import { useSegments } from './hooks/useSegments';
import { searchSegments, calculateStatistics } from './utils/segmentUtils';
import { Segment } from './types/Segment';
import { Bridge } from './types/Bridge';
import { loadBridgesFromExcel, loadBridgesFromPublic } from './utils/bridgeLoader';
import { loadDrenajePluvialFromPublic, DrenajePluvialData } from './utils/drenajePluvialLoader';
import { Bar, Pie } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  Title,
  Tooltip,
  Legend,
} from 'chart.js';
import ChartDataLabels from 'chartjs-plugin-datalabels';

function App() {
  const { segments, loading, error } = useSegments();
  const [selectedSegment, setSelectedSegment] = useState<Segment | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeMenu, setActiveMenu] = useState<string>('Home');
  const [pointsList, setPointsList] = useState<Array<{id: number, name: string, lat: number, lng: number, sequence: number, referencia?: string}>>([]);
  const [nextSequence, setNextSequence] = useState<number>(1);
  const [groupPoints, setGroupPoints] = useState<Array<{id: number, name: string, lat: number, lng: number, sequence: number, referencia?: string}>>([]);
  const [paginationStart, setPaginationStart] = useState<number>(0);
  const [selectedAction, setSelectedAction] = useState<string>('');
  const [dropdownUpdateTrigger, setDropdownUpdateTrigger] = useState<number>(0);
  const [cumulativeData, setCumulativeData] = useState<any>(null);
  const [pkData, setPkData] = useState<any>(null);
  const [selectedElementGroup, setSelectedElementGroup] = useState<string>('');
  const [filteredPkElements, setFilteredPkElements] = useState<any[]>([]);
  const [pkDataLoading, setPkDataLoading] = useState<boolean>(false);
  const [basicInfoData, setBasicInfoData] = useState<any>(null);
  const [basicInfoLoading, setBasicInfoLoading] = useState<boolean>(false);
  const [segmentBasicInfo, setSegmentBasicInfo] = useState<any>(null);
  const [basicInfoScrollPosition, setBasicInfoScrollPosition] = useState<number>(0);
  const [showHistoricalActivities, setShowHistoricalActivities] = useState<boolean>(false);
  const [dropdownValue, setDropdownValue] = useState<string>('');
  
  // Bridge localization state
  const [bridges, setBridges] = useState<Bridge[]>([]);
  const [selectedBridge, setSelectedBridge] = useState<Bridge | null>(null);
  const [bridgesLoading, setBridgesLoading] = useState<boolean>(false);
  const bridgeMarkersRef = useRef<Map<string, any>>(new Map());
  
  // Drenaje Pluvial state
  const [drenajeData, setDrenajeData] = useState<DrenajePluvialData[]>([]);
  const [drenajeLoading, setDrenajeLoading] = useState<boolean>(false);
  const [startYear, setStartYear] = useState<number>(2020);
  const [endYear, setEndYear] = useState<number>(2024);
  const [showStatistics, setShowStatistics] = useState<boolean>(false);
  const [selectedColumn, setSelectedColumn] = useState<string>('Limpieza y mantenimiento de puntos');
  
  // Column options (columns D to O) with units
  const columnOptions = [
    'Limpieza y mantenimiento de puntos',
    'Imbornales Limpiados',
    'Parrillas Intervenidas',
    'Alcantarillado',
    'Bote de sedimento',
    'Reparacion de conten',
    'Colocacion de tapas o levantamiento',
    'Losa de Imbornal',
    'Reconstruccion de acera',
    'Cuneteo',
    'Ruta diaria',
    'Colocacion de parrillas'
  ];

  // Units mapping for each column
  const columnUnits: { [key: string]: string } = {
    'Limpieza y mantenimiento de puntos': 'puntos',
    'Imbornales Limpiados': 'uds.',
    'Parrillas Intervenidas': 'uds.',
    'Alcantarillado': 'ml',
    'Bote de sedimento': 'm3',
    'Reparacion de conten': 'ML.',
    'Colocacion de tapas o levantamiento': 'Uds',
    'Losa de Imbornal': 'M2',
    'Reconstruccion de acera': 'M2',
    'Cuneteo': 'Ml.',
    'Ruta diaria': 'Km',
    'Colocacion de parrillas': 'Ud.'
  };
  
  // Register Chart.js components
  ChartJS.register(
    CategoryScale,
    LinearScale,
    BarElement,
    ArcElement,
    Title,
    Tooltip,
    Legend,
    ChartDataLabels
  );
  
  // Mock data for historical activities - in production this would come from an API
  const historicalActivities = [
    {
      no: 1,
      actividad: 'Reservado',
      inicia: '2024-01-15',
      finaliza: '2024-02-20',
      autoriza: 'Juan Pérez',
      codigo: '1234'
    },
    {
      no: 2,
      actividad: 'En actividad',
      inicia: '2024-02-20',
      finaliza: '2024-03-30',
      autoriza: 'María González',
      codigo: '5678'
    },
    {
      no: 3,
      actividad: 'Programado',
      inicia: '2024-04-01',
      finaliza: '2024-05-15',
      autoriza: 'Carlos Rodríguez',
      codigo: '9012'
    },
    {
      no: 4,
      actividad: 'Disponible',
      inicia: new Date().toISOString().split('T')[0],
      finaliza: 'N/A',
      autoriza: 'Sistema',
      codigo: '0000'
    }
  ];

  // Debug: Log when selectedSegment changes
  useEffect(() => {
    console.log('selectedSegment changed to:', selectedSegment);
    if (selectedSegment) {
      console.log('New selectedSegment ID:', selectedSegment.id);
      console.log('New selectedSegment street_code:', selectedSegment.street_code);
      // Update dropdown value when selectedSegment changes
      setDropdownValue(selectedSegment.id);
    }
  }, [selectedSegment]);

  // Calculate statistics
  const statistics = useMemo(() => calculateStatistics(segments), [segments]);

  // Fetch cumulative distribution data
  useEffect(() => {
    fetch('/cumulative_distribution.json')
      .then(res => res.json())
      .then(data => setCumulativeData(data))
      .catch(err => console.error('Error loading cumulative data:', err));
  }, []);

  // Fetch PK elements data - lazy loading when needed
  const loadPkData = useCallback(async () => {
    if (pkData) return pkData; // Already loaded
    
    setPkDataLoading(true);
    try {
      const response = await fetch('/pk_elements_optimized.json');
      const data = await response.json();
      setPkData(data);
      return data;
    } catch (err) {
      console.error('Error loading PK data:', err);
      return null;
    } finally {
      setPkDataLoading(false);
    }
  }, [pkData]);

  // Load basic info data
  const loadBasicInfoData = useCallback(async () => {
    if (basicInfoData) return basicInfoData;
    
    setBasicInfoLoading(true);
    try {
      const response = await fetch('/basic_segment_info.json');
      const data = await response.json();
      setBasicInfoData(data);
      return data;
    } catch (err) {
      console.error('Error loading basic info data:', err);
      return null;
    } finally {
      setBasicInfoLoading(false);
    }
  }, [basicInfoData]);

  // Preload PK data when complementaria action is selected
  useEffect(() => {
    if (selectedAction === 'ver' && !pkData && !pkDataLoading) {
      loadPkData();
    }
  }, [selectedAction, pkData, pkDataLoading, loadPkData]);

  // Preload basic info data when actualizar action is selected
  useEffect(() => {
    if (selectedAction === 'actualizar' && !basicInfoData && !basicInfoLoading) {
      loadBasicInfoData();
    }
  }, [selectedAction, basicInfoData, basicInfoLoading, loadBasicInfoData]);

  // Handle segment click
  const handleSegmentClick = useCallback((segment: Segment) => {
    setSelectedSegment(segment);
    console.log('Segment clicked:', segment);
    
    // Highlight segment and recenter map at zoom 18
    if ((window as any).highlightSegment) {
      console.log('Calling highlightSegment from segment click...');
      (window as any).highlightSegment(segment);
    } else {
      console.error('highlightSegment function not available');
    }
    if ((window as any).recenterMapToSegment) {
      console.log('Calling recenterMapToSegment from segment click...');
      (window as any).recenterMapToSegment(segment, 18);
    } else {
      console.error('recenterMapToSegment function not available');
    }
  }, []);

  // Handle dropdown selection - treat it as a NEW SEARCH, just like searching for a street code
  const handleDropdownSelection = useCallback((segmentId: string) => {
    console.log('=== DROPDOWN SELECTION: Treating as NEW SEARCH ===');
    console.log('Selected segment ID from dropdown:', segmentId);
    console.log('Type of segmentId:', typeof segmentId);
    
    // Find the segment in our segments array
    const selected = segments.find(s => s.id === segmentId);
    console.log('Found segment:', selected);
    
    if (!selected) {
      console.error('Segment not found with id:', segmentId);
      console.log('Available segment IDs (first 10):', segments.slice(0, 10).map(s => ({ id: s.id, street_code: s.street_code })));
      return;
    }
    
    // Validate segment has required properties for map highlighting
    if (!selected.coords || !Array.isArray(selected.coords) || selected.coords.length < 2) {
      console.error('Selected segment has invalid coordinates:', selected.coords);
      console.log('Segment details:', selected);
      return;
    }
    
    console.log('Segment validation passed - coords length:', selected.coords.length);
    
    console.log('Treating dropdown selection as new search for segment:', selected.street_code);
    console.log('Selected segment details:', {
      id: selected.id,
      street_code: selected.street_code,
      street_name: selected.street_name || selected.name
    });
    
    // Clear previous actions when selecting a new segment from dropdown
    setSelectedAction('');
    setShowHistoricalActivities(false);
    
    // Update selectedSegment immediately to fix dropdown value
    setSelectedSegment(selected);
    
    // Highlight segment and recenter map at zoom 18
    console.log('=== MAP HIGHLIGHTING DEBUG ===');
    console.log('Selected segment for highlighting:', selected);
    console.log('Selected segment coords:', selected.coords);
    console.log('Selected segment street_code:', selected.street_code);
    
    // Use the same approach as clicking on the map - this should work
    console.log('=== USING HANDLE SEGMENT CLICK APPROACH ===');
    console.log('Calling handleSegmentClick with selected segment:', selected);
    
    // First, update the selectedSegment state
    setSelectedSegment(selected);
    
    // Then try to highlight and recenter with multiple attempts
    const tryHighlightAndRecenter = (attempt: number = 1) => {
      console.log(`=== ATTEMPT ${attempt} TO HIGHLIGHT AND RECENTER ===`);
      
      if ((window as any).highlightSegment) {
        console.log('Calling highlightSegment from window...');
        try {
          (window as any).highlightSegment(selected);
          console.log('✅ highlightSegment called successfully');
        } catch (error) {
          console.error('❌ Error calling highlightSegment:', error);
        }
      } else {
        console.log('❌ highlightSegment not available on window');
        if (attempt < 5) {
          console.log(`Retrying in 200ms (attempt ${attempt + 1}/5)...`);
          setTimeout(() => tryHighlightAndRecenter(attempt + 1), 200);
        }
      }
      
      if ((window as any).recenterMapToSegment) {
        console.log('Calling recenterMapToSegment from window...');
        try {
          (window as any).recenterMapToSegment(selected, 18);
          console.log('✅ recenterMapToSegment called successfully');
        } catch (error) {
          console.error('❌ Error calling recenterMapToSegment:', error);
        }
      } else {
        console.log('❌ recenterMapToSegment not available on window');
        if (attempt < 5) {
          console.log(`Retrying in 200ms (attempt ${attempt + 1}/5)...`);
          setTimeout(() => tryHighlightAndRecenter(attempt + 1), 200);
        }
      }
    };
    
    // Try immediately and with delays
    tryHighlightAndRecenter();
    setTimeout(() => tryHighlightAndRecenter(2), 100);
    setTimeout(() => tryHighlightAndRecenter(3), 300);
    setTimeout(() => tryHighlightAndRecenter(4), 500);
    
    // The handleSegmentClick should handle both highlighting and recentering
    // No need for additional complex logic
    
    console.log('=== END MAP HIGHLIGHTING DEBUG ===');
    
    // Force dropdown to update by triggering re-render
    setDropdownUpdateTrigger(prev => prev + 1);
    
    console.log('Dropdown selection complete - segment should now be visible on map');
  }, [segments]);

  // Helper function to normalize street names for comparison
  const normalizeStreetName = useCallback((name: string | undefined): string => {
    if (!name || name === 'N/A') return '';
    return name.trim().toLowerCase();
  }, []);

  // Helper function to check if two street names match
  const streetNamesMatch = useCallback((name1: string | undefined, name2: string | undefined): boolean => {
    // Handle null/undefined cases
    if (!name1 && !name2) return false;
    if (!name1 || !name2) return false;
    
    // Handle empty strings and N/A
    if (name1 === 'N/A' || name2 === 'N/A') return false;
    if (name1.trim() === '' || name2.trim() === '') return false;
    
    const norm1 = normalizeStreetName(name1);
    const norm2 = normalizeStreetName(name2);
    
    // Both empty after normalization - they don't match
    if (!norm1 && !norm2) return false;
    
    // One empty after normalization, one not - they don't match
    if (!norm1 || !norm2) return false;
    
    // Both have names - exact match
    const matches = norm1 === norm2;
    
    // Debug logging for troubleshooting
    if (norm1 === 'calle central' || norm2 === 'calle central') {
      console.log(`[STREET MATCH DEBUG] Comparing "${name1}" (${norm1}) with "${name2}" (${norm2}): ${matches}`);
    }
    
    return matches;
  }, [normalizeStreetName]);

  // Handle adding a single point
  const handleAddPoint = useCallback((lat: number, lng: number, name?: string) => {
    const newPoint = {
      id: Date.now(),
      name: name || `Punto ${nextSequence}`,
      lat,
      lng,
      sequence: nextSequence
    };
    setPointsList(prev => [...prev, newPoint]);
    setNextSequence(prev => prev + 1);
    
    // Add marker to map (blue marker for individual points)
    if ((window as any).addMarkerToMapWithSequence) {
      (window as any).addMarkerToMapWithSequence(newPoint.lat, newPoint.lng, newPoint.name, newPoint.id, newPoint.sequence);
    }
  }, [nextSequence]);

  // Handle uploading multiple points (for Localización grupal)
  const handleUploadPoints = useCallback((points: Array<{lat: number, lng: number, name?: string, referencia?: string}>) => {
    const newPoints = points.map((point, index) => ({
      id: Date.now() + index,
      name: point.name || `Punto ${nextSequence + index}`,
      lat: point.lat,
      lng: point.lng,
      sequence: nextSequence + index,
      referencia: point.referencia || `REF-${(nextSequence + index).toString().padStart(8, '0')}`
    }));
    
    // Add to group points for "Localización grupal" only
    setGroupPoints(prev => [...prev, ...newPoints]);
    setNextSequence(prev => prev + points.length);
    
    // Add markers to map with sequence numbers
    newPoints.forEach(point => {
      if ((window as any).addMarkerToMapWithSequence) {
        (window as any).addMarkerToMapWithSequence(point.lat, point.lng, point.name, point.id, point.sequence);
      }
    });
  }, [nextSequence]);

  // Handle deleting a point
  const handleDeletePoint = useCallback((pointId: number) => {
    setPointsList(prev => prev.filter(point => point.id !== pointId));
    setGroupPoints(prev => prev.filter(point => point.id !== pointId));
    
    // Remove marker from map
    if ((window as any).removeMarkerFromMap) {
      (window as any).removeMarkerFromMap(pointId);
    }
  }, []);

  // Handle search by name
  const handleSearch = useCallback((query: string) => {
    setSearchQuery(query);
    if (query.trim() === '') {
      setSelectedSegment(null);
      return;
    }

    // Find segments matching the search query
    const matchingSegments = searchSegments(segments, query);

    if (matchingSegments.length > 0) {
      // Select the first matching segment
      setSelectedSegment(matchingSegments[0]);
      
      // Highlight segment and recenter map at zoom 18
      if ((window as any).highlightSegment) {
        (window as any).highlightSegment(matchingSegments[0]);
      }
      if ((window as any).recenterMapToSegment) {
        (window as any).recenterMapToSegment(matchingSegments[0], 18);
      }
      
      console.log('Found matching segments:', matchingSegments);
    } else {
      setSelectedSegment(null);
    }
  }, [segments]);

  // Handle search by code
  const handleSearchByCode = useCallback((municipality: string, code: string) => {
    const fullCode = `${municipality}-${code.padStart(6, '0')}`;
    console.log('Searching by code:', fullCode);
    
    // Find segments matching the street code
    const matchingSegments = segments.filter(segment => {
      const segmentCode = segment.street_code || '';
      return segmentCode === fullCode || segmentCode.includes(fullCode);
    });

    if (matchingSegments.length > 0) {
      // Select the first matching segment
      setSelectedSegment(matchingSegments[0]);
      
      // Highlight segment and recenter map at zoom 18
      if ((window as any).highlightSegment) {
        (window as any).highlightSegment(matchingSegments[0]);
      }
      if ((window as any).recenterMapToSegment) {
        (window as any).recenterMapToSegment(matchingSegments[0], 18);
      }
      
      console.log('Found matching segments by code:', matchingSegments);
    } else {
      setSelectedSegment(null);
      alert(`No se encontró ningún segmento con el código: ${fullCode}`);
    }
  }, [segments]);

  // Clear selection
  const handleClearSelection = useCallback(() => {
    setSelectedSegment(null);
    setSearchQuery('');
    setSelectedAction('');
    setShowHistoricalActivities(false);
    
    // Unhighlight segment
    if ((window as any).unhighlightSegment) {
      (window as any).unhighlightSegment();
    }
  }, []);

  // Load segments manually
  const handleLoadSegments = useCallback(() => {
    console.log('Manual load segments triggered');
    // Call the global function exposed by MapComponent
    if ((window as any).loadSegmentsForCurrentView) {
      (window as any).loadSegmentsForCurrentView();
    }
  }, []);

  // Fixed categories from the image - these are the official categories
  const pkElementCategories = [
    'Estructura de Pavimento',
    'Superficie de Movimiento',
    'Zona Peatonal',
    'Alumbrado Público & ITS',
    'Energía Eléctrica',
    'Telecomunicaciones',
    'Ciclo Agua Lluvia',
    'Ciclo Agua Potable',
    'Ciclo Agua Residuales',
    'Gas & Otros Fluidos',
    'Arborización & Activos Verdes',
    'Mobiliario Urbano',
    'Movilidad sostenible'
  ];

  // Helper function to count words
  const countWords = (text: string): number => {
    if (!text || text.trim() === '') return 0;
    return text.trim().split(/\s+/).filter(word => word.length > 0).length;
  };

  // Dynamic column definitions matching Excel columns
  const dynamicColumnKeys = [
    { key: 'Espesor', label: 'Espesor (m)' },
    { key: 'Diámetro', label: 'Diámetro (m)' },
    { key: 'Longitud', label: 'Longitud (m)' },
    { key: 'Area', label: 'Area (m2)' },
    { key: 'Cantidad', label: 'Cantidad' }
  ];

  // Helper function to determine which dynamic columns to show
  const getVisibleDynamicColumns = useCallback((elements: any[]) => {
    if (!elements || elements.length === 0) return [];
    
    const visibleCols: Array<{key: string, label: string, type: string}> = [];
    
    dynamicColumnKeys.forEach(col => {
      // Check if at least one element has a non-N/A value for this column
      const hasNonNAValue = elements.some((element: any) => {
        const colData = element[col.key];
        if (!colData) return false;
        
        // Handle object format with type property
        if (typeof colData === 'object' && colData.type) {
          return colData.type !== 'N/A';
        }
        
        // Handle string format (legacy)
        if (typeof colData === 'string') {
          return colData.toLowerCase() !== 'n/a' && colData.toLowerCase() !== 'na' && colData.trim() !== '';
        }
        
        return false;
      });
      
      if (hasNonNAValue) {
        // Determine the type from the first non-N/A element
        const firstElement = elements.find((element: any) => {
          const colData = element[col.key];
          if (!colData) return false;
          if (typeof colData === 'object' && colData.type) {
            return colData.type !== 'N/A';
          }
          if (typeof colData === 'string') {
            return colData.toLowerCase() !== 'n/a' && colData.toLowerCase() !== 'na' && colData.trim() !== '';
          }
          return false;
        });
        
        if (firstElement) {
          const colData = firstElement[col.key];
          let colType = 'text';
          
          if (typeof colData === 'object' && colData.type) {
            colType = colData.type === 'number' ? 'number' : 'text';
          } else if (typeof colData === 'string') {
            const lowerVal = colData.toLowerCase().trim();
            if (lowerVal === 'number') {
              colType = 'number';
            } else if (lowerVal === 'text') {
              colType = 'text';
            } else {
              // Try to parse as number
              try {
                parseFloat(colData);
                colType = 'number';
              } catch {
                colType = 'text';
              }
            }
          }
          
          visibleCols.push({ ...col, type: colType });
        }
      }
    });
    
    return visibleCols;
  }, []);

  // Handle PK element group selection
  const handleElementGroupChange = useCallback(async (group: string) => {
    setSelectedElementGroup(group);
    
    // Load PK data if not already loaded
    if (!pkData) {
      await loadPkData();
    }
    
    // Wait for data to be loaded, then filter
    const currentPkData = pkData || await loadPkData();
    if (currentPkData && group) {
      // Filter by group, but also handle variations in group names
      const filtered = currentPkData.elements.filter((element: any) => {
        const elementGroup = element.group || element.x_element_group || '';
        // Match exact group or handle variations
        return elementGroup === group || 
               elementGroup.replace(/&/g, '&').replace(/\s+/g, ' ').trim() === group ||
               // Handle old name variations
               (group === 'Zona Peatonal' && (elementGroup === 'Reino Peatonal' || elementGroup.includes('Peatonal'))) ||
               (group === 'Ciclo Agua Residuales' && (elementGroup === 'Ciclo Aguas Residuales' || elementGroup.includes('Residuales'))) ||
               (group === 'Arborización & Activos Verdes' && (elementGroup === 'Arbolado & Activos Verdes' || elementGroup.includes('Arborización') || elementGroup.includes('Arbolado'))) ||
               (group === 'Mobiliario Urbano' && (elementGroup === 'Mobiliario Urbano & Comodidad' || elementGroup.includes('Mobiliario'))) ||
               (group === 'Movilidad sostenible' && (elementGroup === 'Micro-Movilidad & Nuevas Movilidades' || elementGroup.includes('Movilidad')));
      });
      setFilteredPkElements(filtered);
    } else {
      setFilteredPkElements([]);
    }
  }, [pkData, loadPkData]);

  // Handle PK element dynamic column value change
  const handlePkElementValueChange = useCallback((pkCode: string, columnKey: string, value: string) => {
    setFilteredPkElements(prev => 
      prev.map(element => 
        element.pk === pkCode 
          ? { 
              ...element, 
              user_values: {
                ...(element.user_values || {}),
                [columnKey]: value
              }
            }
          : element
      )
    );
  }, []);

  // Handle PK element description change
  const handlePkElementDescriptionChange = useCallback((pkCode: string, value: string) => {
    const wordCount = countWords(value);
    if (wordCount > 300) {
      // Limit to 300 words
      const words = value.trim().split(/\s+/).slice(0, 300);
      value = words.join(' ');
    }
    
    setFilteredPkElements(prev => 
      prev.map(element => 
        element.pk === pkCode 
          ? { 
              ...element, 
              descripcion: value
            }
          : element
      )
    );
  }, []);

  // Export all descriptions to view
  const exportAllDescriptions = useCallback(() => {
    if (!filteredPkElements || filteredPkElements.length === 0) {
      alert('No hay elementos para exportar');
      return;
    }

    const descriptions = filteredPkElements
      .filter((element: any) => element.descripcion && element.descripcion.trim() !== '')
      .map((element: any) => ({
        PK: element.pk,
        Elemento: element.name,
        Descripción: element.descripcion,
        'Palabras': countWords(element.descripcion)
      }));

    if (descriptions.length === 0) {
      alert('No hay descripciones guardadas para mostrar');
      return;
    }

    // Create CSV content
    const csvContent = [
      'PK,Elemento,Descripción,Palabras',
      ...descriptions.map(item => 
        `"${item.PK}","${item.Elemento}","${item.Descripción.replace(/"/g, '""')}",${item.Palabras}`
      )
    ].join('\n');

    // Create and download CSV
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `descripciones_${selectedElementGroup.replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();

    // Also show in alert with option to view in console
    const totalWords = descriptions.reduce((sum, item) => sum + item.Palabras, 0);
    alert(`✅ Exportadas ${descriptions.length} descripciones con ${totalWords} palabras totales.\n\nTambién puedes ver todas las descripciones en la consola del navegador (F12).`);
    
    // Log to console for easy viewing
    console.log('=== DESCRIPCIONES DE ELEMENTOS ===');
    console.log(`Grupo: ${selectedElementGroup}`);
    console.log(`Total elementos: ${descriptions.length}`);
    descriptions.forEach((item, index) => {
      console.log(`\n${index + 1}. ${item.PK} - ${item.Elemento} (${item.Palabras} palabras):`);
      console.log(item.Descripción);
    });
  }, [filteredPkElements, selectedElementGroup]);

  // Handle basic info value change
  const handleBasicInfoValueChange = useCallback((fieldName: string, value: string) => {
    setSegmentBasicInfo((prev: any) => ({
      ...prev,
      [fieldName]: value
    }));
  }, []);

  // Update segment basic info when selectedSegment changes
  useEffect(() => {
    if (selectedSegment && basicInfoData) {
      // Create basic info object from selected segment
      const basicInfo: any = {};
      basicInfoData.fields.forEach((field: any) => {
        const value = selectedSegment[field.name];
        basicInfo[field.name] = value !== undefined ? String(value) : '';
      });
      setSegmentBasicInfo(basicInfo);
    }
  }, [selectedSegment, basicInfoData]);

  // Handle menu change and clear searches
  const handleMenuChange = useCallback((menu: string) => {
    setActiveMenu(menu);
    // Clear previous searches when switching menu items
    setSelectedSegment(null);
    setSearchQuery('');
    if (menu === 'Manejar segmentos') {
      setSelectedAction('actualizar'); // Set default action for "Manejar segmentos"
    } else {
      setSelectedAction('');
    }
    
    // Clear PK data when switching away from Manejar segmentos
    if (menu !== 'Manejar segmentos') {
      setSelectedElementGroup('');
      setFilteredPkElements([]);
    }
    
    // Unhighlight any selected segment
    if ((window as any).unhighlightSegment) {
      (window as any).unhighlightSegment();
    }
  }, []);

  // Expose global functions for inter-component communication
  useEffect(() => {
    (window as any).clearAllPointsFromApp = () => {
      setPointsList([]);
      setNextSequence(1);
    };
  }, []);

  // Add bridges to map
  const addBridgesToMap = useCallback((bridgesData: Bridge[]) => {
    // Clear existing markers
    bridgeMarkersRef.current.forEach((marker) => {
      if ((window as any).removeBridgeMarker) {
        (window as any).removeBridgeMarker(marker);
      }
    });
    bridgeMarkersRef.current.clear();

    // Add new markers
    bridgesData.forEach((bridge, index) => {
      if ((window as any).addBridgeMarker) {
        const marker = (window as any).addBridgeMarker(
          bridge.Latitude,
          bridge.Longitude,
          bridge,
          index + 1
        );
        if (marker) {
          bridgeMarkersRef.current.set(bridge.Codigo, marker);
        }
      }
    });
  }, []);

  // Load bridges handler
  const handleLoadBridges = useCallback(async () => {
    setBridgesLoading(true);
    try {
      // Try to load from public folder first
      let loadedBridges = await loadBridgesFromPublic();
      
      // If no bridges loaded, try file input
      if (loadedBridges.length === 0) {
        // Create file input element
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.xlsx,.xls';
        input.onchange = async (e) => {
          const file = (e.target as HTMLInputElement).files?.[0];
          if (file) {
            try {
              const bridgesData = await loadBridgesFromExcel(file);
              setBridges(bridgesData);
              addBridgesToMap(bridgesData);
            } catch (error) {
              console.error('Error loading bridges:', error);
              alert('Error al cargar el archivo de puentes');
            }
          }
          setBridgesLoading(false);
        };
        input.click();
        return;
      }
      
      setBridges(loadedBridges);
      addBridgesToMap(loadedBridges);
    } catch (error) {
      console.error('Error loading bridges:', error);
      alert('Error al cargar los puentes');
    } finally {
      setBridgesLoading(false);
    }
  }, [addBridgesToMap]);

  // Calculate bridge statistics
  const bridgeStats = useMemo(() => {
    if (bridges.length === 0) {
      return {
        totalLength: 0,
        totalBridges: 0,
        metallic: 0,
        hormigonArmado: 0,
        puentePeatonal: 0,
        otro: 0,
        maxCount: 0
      };
    }

    const totalBridges = bridges.length;
    const totalLength = bridges.reduce((sum, bridge) => {
      const length = typeof bridge['Longitud (m)'] === 'number' 
        ? bridge['Longitud (m)'] 
        : parseFloat(String(bridge['Longitud (m)'] || bridge.Longitud || '0'));
      return sum + (isNaN(length) ? 0 : length);
    }, 0);

    const tipoCounts = {
      metallic: 0,
      hormigonArmado: 0,
      puentePeatonal: 0,
      otro: 0
    };

    bridges.forEach(bridge => {
      const tipo = String(bridge['Tipo de Estructura'] || '').trim();
      const tipoLower = tipo.toLowerCase();
      
      // Check for "Metálica", "Metalica", "metalica", "metálica" (case-insensitive)
      if (tipoLower.includes('metálica') || tipoLower.includes('metalica')) {
        tipoCounts.metallic++;
      } 
      // Check for "hormigón", "Hormigon", "Hormigón", "hormigon" (case-insensitive)
      else if (tipoLower.includes('hormigón') || tipoLower.includes('hormigon')) {
        tipoCounts.hormigonArmado++;
      } 
      // Check for "peatonal"
      else if (tipoLower.includes('peatonal')) {
        tipoCounts.puentePeatonal++;
      } 
      // All other bridges that don't match the above categories
      else if (tipo !== '') {
        tipoCounts.otro++;
      }
    });

    const maxCount = Math.max(
      tipoCounts.metallic,
      tipoCounts.hormigonArmado,
      tipoCounts.puentePeatonal,
      tipoCounts.otro
    );

    return {
      totalLength,
      totalBridges,
      ...tipoCounts,
      maxCount: maxCount || 1 // Avoid division by zero
    };
  }, [bridges]);

  // Handle bridge marker click
  const handleBridgeClick = useCallback((bridge: Bridge) => {
    setSelectedBridge(bridge);
  }, []);

  // Handle loading Drenaje Pluvial data
  const handleLoadDrenajeData = useCallback(async () => {
    setDrenajeLoading(true);
    try {
      const data = await loadDrenajePluvialFromPublic();
      setDrenajeData(data);
    } catch (error) {
      console.error('Error loading Drenaje Pluvial data:', error);
    } finally {
      setDrenajeLoading(false);
    }
  }, []);

  // Calculate chart data for inversion by year
  const inversionChartData = useMemo(() => {
    if (drenajeData.length === 0) {
      return {
        labels: [],
        datasets: []
      };
    }

    // Filter data by selected year range
    const filteredData = drenajeData.filter(item => 
      item.Año >= startYear && item.Año <= endYear
    );

    // Group by year and sum inversions
    const yearTotals: { [key: number]: number } = {};
    filteredData.forEach(item => {
      if (!yearTotals[item.Año]) {
        yearTotals[item.Año] = 0;
      }
      yearTotals[item.Año] += item['Inversion (RD$)'];
    });

    // Sort years
    const years = Object.keys(yearTotals).map(Number).sort((a, b) => a - b);
    const totals = years.map(year => yearTotals[year]);

    return {
      labels: years.map(year => year.toString()),
      datasets: [
        {
          label: 'Inversión (RD$)',
          data: totals,
          backgroundColor: 'rgba(54, 162, 235, 0.6)',
          borderColor: 'rgba(54, 162, 235, 1)',
          borderWidth: 1,
        },
      ],
    };
  }, [drenajeData, startYear, endYear]);

  const inversionChartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        display: true,
        position: 'top' as const,
      },
      title: {
        display: false,
      },
    },
    scales: {
      y: {
        beginAtZero: true,
        ticks: {
          callback: function(value: any) {
            return new Intl.NumberFormat('es-DO', {
              style: 'currency',
              currency: 'DOP',
              minimumFractionDigits: 0,
            }).format(value);
          },
        },
      },
    },
  };

  // Calculate pie chart data for selected column
  const pieChartData = useMemo(() => {
    if (drenajeData.length === 0 || !selectedColumn) {
      return {
        labels: [],
        datasets: []
      };
    }

    // Filter data by selected year range
    const filteredData = drenajeData.filter(item => 
      item.Año >= startYear && item.Año <= endYear
    );

    // Group by year and sum values for selected column
    const yearTotals: { [key: number]: number } = {};
    filteredData.forEach(item => {
      const columnValue = item[selectedColumn as keyof DrenajePluvialData] as number;
      if (!yearTotals[item.Año]) {
        yearTotals[item.Año] = 0;
      }
      yearTotals[item.Año] += columnValue || 0;
    });

    // Sort years - ensure all years in range are included, even if 0
    const allYears = [];
    for (let year = startYear; year <= endYear; year++) {
      allYears.push(year);
    }
    const years = allYears.filter(year => yearTotals[year] !== undefined || filteredData.some(item => item.Año === year));
    const totals = years.map(year => yearTotals[year] || 0);

    // Generate colors for pie chart
    const colors = [
      'rgba(54, 162, 235, 0.6)',
      'rgba(255, 99, 132, 0.6)',
      'rgba(75, 192, 192, 0.6)',
      'rgba(255, 206, 86, 0.6)',
      'rgba(153, 102, 255, 0.6)',
    ];
    const borderColors = [
      'rgba(54, 162, 235, 1)',
      'rgba(255, 99, 132, 1)',
      'rgba(75, 192, 192, 1)',
      'rgba(255, 206, 86, 1)',
      'rgba(153, 102, 255, 1)',
    ];

    return {
      labels: years.map(year => year.toString()),
      datasets: [
        {
          label: selectedColumn,
          data: totals,
          backgroundColor: colors.slice(0, years.length),
          borderColor: borderColors.slice(0, years.length),
          borderWidth: 1,
        },
      ],
    };
  }, [drenajeData, startYear, endYear, selectedColumn]);

  const pieChartOptions = {
    responsive: true,
    maintainAspectRatio: true,
    aspectRatio: 1.5,
    layout: {
      padding: {
        top: 10,
        bottom: 10,
        left: 10,
        right: 10,
      },
    },
    plugins: {
      legend: {
        display: true,
        position: 'right' as const,
        labels: {
          boxWidth: 12,
          padding: 8,
          usePointStyle: true,
        },
      },
      title: {
        display: false,
      },
      tooltip: {
        callbacks: {
          label: function(context: any) {
            const label = context.label || '';
            const value = context.parsed || 0;
            const total = context.dataset.data.reduce((a: number, b: number) => a + b, 0);
            const percentage = total > 0 ? ((value / total) * 100).toFixed(2) : '0.00';
            const unit = columnUnits[selectedColumn] || '';
            return `${label}: ${value.toLocaleString('es-DO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${unit} (${percentage}%)`;
          },
        },
      },
      datalabels: {
        display: true,
        color: function(context: any) {
          // Use black for all labels
          return '#000000';
        },
        font: {
          weight: 'bold' as const,
          size: 11,
          family: 'Arial, sans-serif',
        },
        anchor: 'center' as const,
        align: function(context: any) {
          // Position labels at the pie edge
          return 'end' as const;
        },
        offset: 3,
        clip: false,
        formatter: function(value: number, context: any) {
          // Always show label for all segments, including zero values
          const val = value || 0;
          const total = context.dataset.data.reduce((a: number, b: number) => (a || 0) + (b || 0), 0);
          const percentage = total > 0 ? ((val / total) * 100).toFixed(1) : '0.0';
          const unit = columnUnits[selectedColumn] || '';
          const formattedValue = val.toLocaleString('es-DO', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
          return `${formattedValue} ${unit}\n${percentage}%`;
        },
      },
    },
  };

  // Auto-load bridges when bridge localization page is opened
  useEffect(() => {
    if (activeMenu === 'LocalizacionPuentes' && bridges.length === 0 && !bridgesLoading) {
      handleLoadBridges();
    }
  }, [activeMenu, bridges.length, bridgesLoading, handleLoadBridges]);


  if (error) {
    return (
      <div className="error-container">
        <h2>Error Loading Application</h2>
        <p>{error}</p>
        <button onClick={() => window.location.reload()}>Retry</button>
      </div>
    );
  }

  return (
    <div className="app">
      {/* Header Strip */}
      <div className="header-strip">
        <img src="/MOPC_logo.png" alt="MOPC Logo" className="header-logo left-logo" />
        <h1>Tablero de control de Mantenimintos e intervenciones en la red vial</h1>
        <img src="/WBG_logo.jpg" alt="WBG Logo" className="header-logo right-logo" />
      </div>
      
      {/* Menu Strip */}
      <div className="menu-strip">
        <div 
          className={`menu-item ${activeMenu === 'Home' ? 'active' : ''}`}
          onClick={() => handleMenuChange('Home')}
        >
          Home
        </div>
        <div 
          className={`menu-item ${activeMenu === 'Search' ? 'active' : ''}`}
          onClick={() => handleMenuChange('Search')}
        >
          Buscar
        </div>
        <div 
          className={`menu-item ${activeMenu === 'Localización puntos' ? 'active' : ''}`}
          onClick={() => handleMenuChange('Localización puntos')}
        >
          Localización puntos
        </div>
        <div 
          className={`menu-item ${activeMenu === 'Localización grupal' ? 'active' : ''}`}
          onClick={() => handleMenuChange('Localización grupal')}
        >
          Localización grupal
        </div>
        <div 
          className={`menu-item ${activeMenu === 'Manejar segmentos' ? 'active' : ''}`}
          onClick={() => handleMenuChange('Manejar segmentos')}
        >
          Manejar segmentos
        </div>
        <div 
          className={`menu-item ${activeMenu === 'LocalizacionPuentes' ? 'active' : ''}`}
          onClick={() => handleMenuChange('LocalizacionPuentes')}
        >
          Localización de puentes
        </div>
        <div 
          className={`menu-item ${activeMenu === 'MantDrenajePluvial' ? 'active' : ''}`}
          onClick={() => handleMenuChange('MantDrenajePluvial')}
        >
          Mant. Drenaje Pluvial
        </div>
      </div>

      {activeMenu === 'MantDrenajePluvial' ? (
        <div className="drenaje-pluvial-page">
          <div className="drenaje-pluvial-main-layout">
            <div className="drenaje-left-column">
              <div className="description-box-wrapper">
                <div className="stats-fancy-line"></div>
                <div className="description-box">
                  <h3>Descripción</h3>
                  <p>En esta ventana se presentan las estadisticas anuales de mantenimientos del drenaje pluvial.</p>
                </div>
              </div>
              
              <div className="period-selection-section">
                <h3>Seleccione el periodo</h3>
                <div className="year-selector-group">
                  <div className="year-selector">
                    <label>Año inicial:</label>
                    <select 
                      value={startYear} 
                      onChange={(e) => setStartYear(parseInt(e.target.value))}
                      className="year-dropdown"
                    >
                      {[2020, 2021, 2022, 2023, 2024].map(year => (
                        <option key={year} value={year}>{year}</option>
                      ))}
                    </select>
                  </div>
                  <div className="year-selector">
                    <label>Año final:</label>
                    <select 
                      value={endYear} 
                      onChange={(e) => setEndYear(parseInt(e.target.value))}
                      className="year-dropdown"
                    >
                      {[2020, 2021, 2022, 2023, 2024].map(year => (
                        <option key={year} value={year}>{year}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
              
              <button 
                className="estadisticas-button"
                onClick={() => {
                  if (drenajeData.length === 0) {
                    handleLoadDrenajeData();
                  }
                  setShowStatistics(true);
                }}
                disabled={drenajeLoading}
              >
                <span className="icon">📊</span> 
                {drenajeLoading ? 'Cargando...' : 'Estadísticas'} 
              </button>
            </div>
            
            <div className="drenaje-canvas-area">
              {showStatistics && (
                <div className="canvas-quadrants">
                  <div className="quadrant quadrant-1">
                    <h4>Inversión por Año</h4>
                    {drenajeData.length > 0 && (
                      <div className="chart-container">
                        <Bar data={inversionChartData} options={inversionChartOptions} />
                      </div>
                    )}
                  </div>
                  <div className="quadrant quadrant-2">
                    <h4>Distribución por Año</h4>
                    <div className="quadrant-dropdown-container">
                      <label>Seleccione columna:</label>
                      <select 
                        value={selectedColumn} 
                        onChange={(e) => setSelectedColumn(e.target.value)}
                        className="quadrant-dropdown"
                      >
                        {columnOptions.map(option => (
                          <option key={option} value={option}>{option}</option>
                        ))}
                      </select>
                    </div>
                    {drenajeData.length > 0 && (
                      <div className="chart-container">
                        <Pie 
                          data={pieChartData} 
                          options={pieChartOptions}
                          plugins={[ChartDataLabels]}
                        />
                      </div>
                    )}
                  </div>
                  <div className="quadrant quadrant-3">
                    <h4>Quadrant 3</h4>
                    {/* Placeholder for future content */}
                  </div>
                  <div className="quadrant quadrant-4">
                    <h4>Quadrant 4</h4>
                    {/* Placeholder for future content */}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : activeMenu === 'LocalizacionPuentes' ? (
        <div className="bridge-localization-page">
          <div className="bridge-localization-header">
            <h2>Localización puentes</h2>
          </div>
          <div className="bridge-localization-main-layout">
            <div className="bridge-left-column">
              <div className="description-box-wrapper">
                <div className="stats-fancy-line"></div>
                <div className="description-box">
                  <h3>Descripción</h3>
                  <p>En esta sección encontrará la información disponible en el inventario de puentes.</p>
                </div>
              </div>
              <button 
                className="load-bridges-button"
                onClick={handleLoadBridges}
                disabled={bridgesLoading}
              >
                <span className="icon">⚙️</span> 
                {bridgesLoading ? 'Cargando...' : 'Cargar puentes'} 
                <span className="icon">➕</span>
              </button>
              {/* Statistics below map */}
              <div className="bridge-stats-section">
                <div className="stats-fancy-line"></div>
                <h3>Estadísticas básicas</h3>
                <div className="stat-item">
                  <span>Longitud de puentes:</span> 
                  <span className="stat-value">
                    {bridgeStats.totalLength.toFixed(2)}m
                  </span>
                </div>
                <div className="stat-item">
                  <span>Número de puentes:</span> 
                  <span className="stat-value">
                    {bridgeStats.totalBridges}
                  </span>
                </div>
                <div className="bar-chart-container">
                  <div className="bar-item">
                    <span>Estructuras metálicas:</span>
                    <div 
                      className="bar orange-bar" 
                      style={{ width: `${bridgeStats.totalBridges > 0 ? (bridgeStats.metallic / bridgeStats.totalBridges) * 100 : 0}%` }}
                    >
                      <span className="bar-number">{bridgeStats.metallic}</span>
                    </div>
                    <span className="bar-percentage">
                      {bridgeStats.totalBridges > 0 ? ((bridgeStats.metallic / bridgeStats.totalBridges) * 100).toFixed(1) : 0}%
                    </span>
                  </div>
                  <div className="bar-item">
                    <span>Hormigon armado:</span>
                    <div 
                      className="bar orange-bar" 
                      style={{ width: `${bridgeStats.totalBridges > 0 ? (bridgeStats.hormigonArmado / bridgeStats.totalBridges) * 100 : 0}%` }}
                    >
                      <span className="bar-number">{bridgeStats.hormigonArmado}</span>
                    </div>
                    <span className="bar-percentage">
                      {bridgeStats.totalBridges > 0 ? ((bridgeStats.hormigonArmado / bridgeStats.totalBridges) * 100).toFixed(1) : 0}%
                    </span>
                  </div>
                  <div className="bar-item">
                    <span>Puente peatonal:</span>
                    <div 
                      className="bar orange-bar" 
                      style={{ width: `${bridgeStats.totalBridges > 0 ? (bridgeStats.puentePeatonal / bridgeStats.totalBridges) * 100 : 0}%` }}
                    >
                      <span className="bar-number">{bridgeStats.puentePeatonal}</span>
                    </div>
                    <span className="bar-percentage">
                      {bridgeStats.totalBridges > 0 ? ((bridgeStats.puentePeatonal / bridgeStats.totalBridges) * 100).toFixed(1) : 0}%
                    </span>
                  </div>
                  <div className="bar-item">
                    <span>Otro:</span>
                    <div 
                      className="bar orange-bar" 
                      style={{ width: `${bridgeStats.totalBridges > 0 ? (bridgeStats.otro / bridgeStats.totalBridges) * 100 : 0}%` }}
                    >
                      <span className="bar-number">{bridgeStats.otro}</span>
                    </div>
                    <span className="bar-percentage">
                      {bridgeStats.totalBridges > 0 ? ((bridgeStats.otro / bridgeStats.totalBridges) * 100).toFixed(1) : 0}%
                    </span>
                  </div>
                </div>
              </div>
            </div>
            
            <div className="bridge-map-area-full">
              <div className="bridge-map-wrapper">
                <BridgeMapComponent
                  bridges={bridges}
                  onBridgeClick={handleBridgeClick}
                  selectedBridge={selectedBridge}
                />
              </div>
              
              <div className="bridge-localization-bottom-panel">
                <div className="selected-bridge-info-panel">
                  <h3>Información del puente seleccionado:</h3>
                  {selectedBridge ? (
                    <BridgeInfoTable bridge={selectedBridge} />
                  ) : (
                    <div className="table-placeholder">
                      Table from DNX_Ptes
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="main-layout">
          <Sidebar
            selectedSegment={selectedSegment}
            setSelectedSegment={setSelectedSegment}
            onSearch={handleSearch}
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
            onClearSelection={handleClearSelection}
            onLoadSegments={handleLoadSegments}
            statistics={statistics}
            activeMenu={activeMenu}
            onSearchByCode={handleSearchByCode}
            onAddPoint={handleAddPoint}
            onUploadPoints={handleUploadPoints}
            pointsList={pointsList}
            onDeletePoint={handleDeletePoint}
            groupPoints={groupPoints}
            setGroupPoints={setGroupPoints}
            paginationStart={paginationStart}
            setPaginationStart={setPaginationStart}
            selectedAction={selectedAction}
            setSelectedAction={setSelectedAction}
            showHistoricalActivities={showHistoricalActivities}
            setShowHistoricalActivities={setShowHistoricalActivities}
          />
          <div className={`main-content ${activeMenu === 'Manejar segmentos' ? 'split-layout' : ''}`}>
          {activeMenu === 'Manejar segmentos' ? (
            <>
              <div className="left-column-info">
                {selectedSegment ? (
                  <>
                    {/* Title with fancy blue line */}
                    <h4 className="segment-quadrant-title">Información del segmento</h4>
                    
                    {/* Street name and code in light grey box */}
                    <div className="street-info-box">
                      {/* Display street name or "Calle NN-YYYYYY" if no name */}
                      <div className="street-name-large">
                        {(() => {
                          const streetName = selectedSegment.street_name || selectedSegment.name;
                          if (streetName && streetName !== 'N/A' && streetName.trim() !== '') {
                            return streetName;
                          } else {
                            // Display "Calle NN-YYYYYY" where YYYYYY is the street code
                            const streetCode = selectedSegment.street_code || '';
                            const codeMatch = streetCode.match(/([A-Z]+)-(\d+)/);
                            if (codeMatch) {
                              return `Calle ${codeMatch[1]}-${codeMatch[2]}`;
                            }
                            return 'Calle NN-000000';
                          }
                        })()}
                      </div>
                      
                      {/* Street code dropdown */}
                      {(() => {
                        const streetName = selectedSegment.street_name || selectedSegment.name;
                        console.log('Current segment street name:', streetName);
                        
                        // Filter segments with the same street name (or no name if this one has no name)
                        const currentName = selectedSegment.street_name || selectedSegment.name;
                        console.log(`[FILTER DEBUG] Current segment name: "${currentName}"`);
                        console.log(`[FILTER DEBUG] Current segment details:`, {
                          id: selectedSegment.id,
                          street_code: selectedSegment.street_code,
                          street_name: selectedSegment.street_name,
                          name: selectedSegment.name
                        });
                        
                        // Check if current segment has a valid street name
                        const hasValidStreetName = currentName && 
                                                 currentName !== 'N/A' && 
                                                 currentName.trim() !== '' && 
                                                 currentName !== 'undefined' && 
                                                 currentName !== 'null';
                        
                        console.log(`[FILTER DEBUG] Has valid street name: ${hasValidStreetName}`);
                        console.log(`[FILTER DEBUG] Current name value: "${currentName}"`);
                        console.log(`[FILTER DEBUG] Current name type: ${typeof currentName}`);
                        console.log(`[FILTER DEBUG] Current name length: ${currentName ? currentName.length : 'N/A'}`);
                        
                        let sameStreetSegments: Segment[] = [];
                        
                        if (hasValidStreetName) {
                          // Only match segments with the same street name
                          console.log(`[FILTER DEBUG] Filtering segments with street name: "${currentName}"`);
                          sameStreetSegments = segments.filter(s => {
                            const segmentName = s.street_name || s.name;
                            const matches = streetNamesMatch(currentName, segmentName);
                            
                            // Debug logging for the first few segments
                            if (sameStreetSegments.length < 5) {
                              console.log(`[FILTER DEBUG] Checking segment ${s.id}: "${segmentName}" vs "${currentName}" = ${matches}`);
                            }
                            
                            return matches;
                          });
                        } else {
                          // If no valid street name, only show the current segment
                          console.log(`[FILTER DEBUG] No valid street name, showing only current segment`);
                          sameStreetSegments = [selectedSegment];
                        }
                        
                        console.log(`[FILTER DEBUG] Found ${sameStreetSegments.length} matching segments out of ${segments.length} total`);
                        
                        // Debug: Show first few matching segments
                        if (sameStreetSegments.length > 0) {
                          console.log(`[FILTER DEBUG] First 5 matching segments:`, sameStreetSegments.slice(0, 5).map(s => ({
                            id: s.id,
                            street_code: s.street_code,
                            street_name: s.street_name,
                            name: s.name
                          })));
                        }
                        
                        // If we have too many segments (likely a data issue), limit to a reasonable number
                        let filteredSegments = sameStreetSegments;
                        if (sameStreetSegments.length > 50) {
                          console.log(`[FILTER DEBUG] Too many segments (${sameStreetSegments.length}), limiting to 50`);
                          console.log(`[FILTER DEBUG] This suggests a data issue - too many segments matched for street "${currentName}"`);
                          // Take the first 50 segments, prioritizing the current one
                          filteredSegments = sameStreetSegments.slice(0, 50);
                        }
                        
                        // Sort segments so that the currently selected one appears first
                        const sortedSegments = filteredSegments.sort((a, b) => {
                          if (a.id === selectedSegment.id) return -1; // Current segment first
                          if (b.id === selectedSegment.id) return 1;
                          return 0; // Keep original order for others
                        });
                        
                        console.log(`Found ${sortedSegments.length} segments with street name "${streetName}"`);
                        console.log('Sorted street segments:', sortedSegments.map(s => ({ 
                          id: s.id, 
                          code: s.street_code, 
                          name: s.street_name || s.name 
                        })));
                        console.log('Current selectedSegment:', selectedSegment);
                        console.log('Current selectedSegment.id:', selectedSegment?.id);
                        
                        return (
                          <div className="street-code-dropdown-container">
                            <div className="civ-label">CIV:</div>
                            {sortedSegments.length > 1 ? (
                              <select 
                                key={`dropdown-${selectedSegment.id}-${dropdownUpdateTrigger}`}
                                className="street-code-dropdown"
                                value={dropdownValue}
                                onChange={(e) => {
                                  console.log('=== DROPDOWN CHANGE EVENT ===');
                                  console.log('Dropdown onChange triggered with value:', e.target.value);
                                  console.log('Current selectedSegment.id before change:', selectedSegment?.id);
                                  console.log('Event target value:', e.target.value);
                                  console.log('Event target type:', typeof e.target.value);
                                  console.log('Current dropdownValue:', dropdownValue);
                                  console.log('Calling handleDropdownSelection...');
                                  
                                  // Update dropdown value immediately
                                  setDropdownValue(e.target.value);
                                  
                                  // Immediately call handleDropdownSelection
                                  handleDropdownSelection(e.target.value);
                                  console.log('=== END DROPDOWN CHANGE EVENT ===');
                                }}
                              >
                                {sortedSegments.map(seg => {
                                  console.log('Creating option for segment:', { id: seg.id, street_code: seg.street_code });
                                  return (
                                    <option key={seg.id} value={seg.id}>
                                      {seg.street_code || seg.id}
                                    </option>
                                  );
                                })}
                              </select>
                            ) : (
                              <div className="street-code-display">
                                {selectedSegment.street_code || 'N/A'}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                    
                    {/* Historical Activities Section - show when button is clicked */}
                    {showHistoricalActivities && (
                      <div className="historical-activities-quadrant-section">
                        <div className="historical-activities-quadrant-header">
                          <h4 className="historical-activities-quadrant-title">Histórico de actividades</h4>
                        </div>
                        <div className="historical-activities-quadrant-table-container">
                          <table className="historical-activities-quadrant-table">
                            <thead>
                              <tr>
                                <th>No</th>
                                <th>Actividad</th>
                                <th>Inicia</th>
                                <th>Finaliza</th>
                                <th>Autoriza</th>
                                <th>Código</th>
                              </tr>
                            </thead>
                            <tbody>
                              {historicalActivities.map((activity) => (
                                <tr key={activity.no}>
                                  <td>{activity.no}</td>
                                  <td>{activity.actividad}</td>
                                  <td>{activity.inicia}</td>
                                  <td>{activity.finaliza}</td>
                                  <td>{activity.autoriza}</td>
                                  <td>{activity.codigo}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                    
                    {/* PK Information Section - only show when "Información complementaria del activo" is selected */}
                    {selectedAction === 'ver' && (
                      <>
                        {/* PK Information Title */}
                        <h4 className="pk-info-title">Información complementaria</h4>
                        
                        {/* Infrastructure Type Dropdown - Show immediately, no loading needed */}
                        <div className="pk-infrastructure-type">
                          <label>Tipo de Infraestructura:</label>
                          <select 
                            value={selectedElementGroup}
                            onChange={(e) => handleElementGroupChange(e.target.value)}
                            className="pk-dropdown"
                          >
                            <option value="">Seleccionar tipo...</option>
                            {pkElementCategories.map((group: string) => (
                              <option key={group} value={group}>
                                {group}
                              </option>
                            ))}
                          </select>
                        </div>
                        
                        {/* Show loading only when filtering elements */}
                        {selectedElementGroup && pkDataLoading && (
                          <div className="pk-loading">Cargando elementos...</div>
                        )}
                        
                        {/* PK Elements Table */}
                        {filteredPkElements.length > 0 && (() => {
                          const visibleDynamicColumns = getVisibleDynamicColumns(filteredPkElements);
                          return (
                            <>
                              <div className="pk-elements-table-container">
                                <table className="pk-elements-table">
                                  <thead>
                                    <tr>
                                      <th>PK</th>
                                      <th>Elemento</th>
                                      {visibleDynamicColumns.map((col) => (
                                        <th key={col.key}>{col.label}</th>
                                      ))}
                                      <th>Descripción</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {filteredPkElements.map((element: any) => {
                                      const currentDescription = element.descripcion || '';
                                      const wordCount = countWords(currentDescription);
                                      return (
                                        <tr key={element.pk}>
                                          <td>{element.pk}</td>
                                          <td>{element.name}</td>
                                          {visibleDynamicColumns.map((col) => {
                                            const currentValue = element.user_values?.[col.key] || '';
                                            return (
                                              <td key={col.key}>
                                                <input
                                                  type={col.type === 'number' ? 'number' : 'text'}
                                                  value={currentValue}
                                                  onChange={(e) => handlePkElementValueChange(element.pk, col.key, e.target.value)}
                                                  className="pk-value-input"
                                                  placeholder={`Ingrese ${col.label.toLowerCase()}...`}
                                                  step={col.type === 'number' ? 'any' : undefined}
                                                />
                                              </td>
                                            );
                                          })}
                                          <td>
                                            <div className="descripcion-input-container">
                                              <textarea
                                                value={currentDescription}
                                                onChange={(e) => handlePkElementDescriptionChange(element.pk, e.target.value)}
                                                className="pk-descripcion-input"
                                                placeholder="Ingrese descripción del elemento (máximo 300 palabras)..."
                                                rows={3}
                                                maxLength={2000}
                                              />
                                              <div className={`word-count ${wordCount >= 300 ? 'warning' : ''}`}>
                                                {wordCount}/300 palabras
                                              </div>
                                            </div>
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                              
                              {/* Button to view all descriptions */}
                              <div className="pk-descriptions-actions">
                                <button 
                                  onClick={exportAllDescriptions}
                                  className="export-descriptions-btn"
                                >
                                  📋 Ver todas las descripciones
                                </button>
                              </div>
                            </>
                          );
                        })()}
                      </>
                    )}
                    
                    {/* Basic Information Section - only show when "Información básica" is selected */}
                    {selectedAction === 'actualizar' && (
                      <>
                        {/* Basic Information Title */}
                        <h4 className="basic-info-title">Información Básica</h4>
                        
                        {/* Basic Information Table */}
                        {basicInfoLoading ? (
                          <div className="basic-info-loading">Cargando datos...</div>
                        ) : basicInfoData && segmentBasicInfo ? (
                          <div className="basic-info-table-container">
                            <div className="basic-info-scroll-container">
                              <table className="basic-info-table">
                                <thead>
                                  <tr>
                                    <th>#</th>
                                    <th>Item</th>
                                    <th>Valor</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {basicInfoData.fields.map((field: any) => (
                                    <tr key={field.id}>
                                      <td className="field-number">{field.id}</td>
                                      <td className="field-label">{field.label}</td>
                                      <td className="field-value">
                                        {field.type === 'boolean' ? (
                                          <select
                                            value={segmentBasicInfo[field.name] || ''}
                                            onChange={(e) => handleBasicInfoValueChange(field.name, e.target.value)}
                                            className="basic-info-input"
                                          >
                                            <option value="">Seleccionar...</option>
                                            <option value="true">Sí</option>
                                            <option value="false">No</option>
                                          </select>
                                        ) : (
                                          <input
                                            type={field.type === 'number' ? 'number' : field.type === 'integer' ? 'number' : 'text'}
                                            value={segmentBasicInfo[field.name] || ''}
                                            onChange={(e) => handleBasicInfoValueChange(field.name, e.target.value)}
                                            className="basic-info-input"
                                            placeholder={`Ingrese ${field.label.toLowerCase()}...`}
                                          />
                                        )}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                            
                            {/* Scroll slider for long lists */}
                            {basicInfoData.fields.length > 10 && (
                              <div className="basic-info-scroll-controls">
                                <input
                                  type="range"
                                  min="0"
                                  max={Math.max(0, basicInfoData.fields.length - 10)}
                                  value={basicInfoScrollPosition}
                                  onChange={(e) => setBasicInfoScrollPosition(parseInt(e.target.value))}
                                  className="basic-info-scroll-slider"
                                />
                                <div className="scroll-info">
                                  Mostrando {basicInfoScrollPosition + 1}-{Math.min(basicInfoScrollPosition + 10, basicInfoData.fields.length)} de {basicInfoData.fields.length} campos
                                </div>
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="basic-info-no-data">No hay datos disponibles</div>
                        )}
                      </>
                    )}
                  </>
                ) : (
                  <div className="no-segment-placeholder">
                    <div className="placeholder-icon">📍</div>
                    <h3>No hay segmento seleccionado</h3>
                    <p>Por favor seleccione un segmento usando una de las siguientes opciones:</p>
                    <ul className="selection-instructions">
                      <li>🔍 <strong>Buscar por nombre</strong> en la barra lateral</li>
                      <li>🔢 <strong>Buscar por código</strong> (DNX-XXXXXX)</li>
                      <li>🗺️ <strong>Hacer clic en el mapa</strong> para seleccionar directamente</li>
                    </ul>
                  </div>
                )}
              </div>
              <div className="map-container">
                <MapComponent
                  segments={segments}
                  onSegmentClick={handleSegmentClick}
                  loading={loading}
                  onLoadSegments={handleLoadSegments}
                />
              </div>
              <div className="map-info-container">
                <h4>Información de la red</h4>
                <div className="network-info-content">
                  <div className="chart-container">
                    {cumulativeData && (
                      <CumulativeChart 
                        data={cumulativeData.cumulative_data} 
                        maxX={cumulativeData.max_length}
                      />
                    )}
                  </div>
                  <div className="network-stats">
                    <div className="network-stat-item">
                      <label>Longitud total de los segmentos:</label>
                      <span>10,714.2 km</span>
                    </div>
                    <div className="network-stat-item">
                      <label>No. segmentos:</label>
                      <span>{cumulativeData?.total_segments?.toLocaleString() || '124,476'}</span>
                    </div>
                    <div className="network-stat-item">
                      <label>Max Length:</label>
                      <span>18990.69m</span>
                    </div>
                    <div className="network-stat-item">
                      <label>Min Length (roads &gt; 10m):</label>
                      <span>10.00m</span>
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <MapComponent
              segments={segments}
              onSegmentClick={handleSegmentClick}
              loading={loading}
              onLoadSegments={handleLoadSegments}
            />
          )}
        </div>
        </div>
      )}
    </div>
  );
}

// Bridge Map Component
interface BridgeMapComponentProps {
  bridges: Bridge[];
  onBridgeClick: (bridge: Bridge) => void;
  selectedBridge: Bridge | null;
}

const BridgeMapComponent: React.FC<BridgeMapComponentProps> = ({ bridges, onBridgeClick, selectedBridge }) => {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);
  const markersRef = useRef<Map<string, any>>(new Map());
  const [mapReady, setMapReady] = useState<boolean>(false);

  useEffect(() => {
    if (!mapRef.current || mapInstanceRef.current) return;

    // Use Leaflet from window (loaded via script tag) or import dynamically
    const initMap = (L: any) => {
      // Fix for default markers
      delete (L.Icon.Default.prototype as any)._getIconUrl;
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
        iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
        shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
      });

      const map = L.map(mapRef.current!, {
        center: [18.4861, -69.9312], // Santo Domingo
        zoom: 13,
        zoomControl: true
      });

      // Add tile layers
      const osmLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors'
      });

      const cartoLayer = L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
        attribution: '© CARTO'
      });

      const esriLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        attribution: '© Esri'
      });

      osmLayer.addTo(map);

      // Add layer control
      const baseMaps = {
        'OpenStreetMap': osmLayer,
        'CartoDB': cartoLayer,
        'Esri Satellite': esriLayer
      };
      L.control.layers(baseMaps).addTo(map);

      mapInstanceRef.current = map;
      setMapReady(true);

      // Expose functions for adding/removing bridge markers
      (window as any).addBridgeMarker = (lat: number, lng: number, bridge: Bridge, number: number) => {
        if (!map) return null;

        // Create custom icon with blue marker and red badge below
        const icon = L.divIcon({
          className: 'bridge-marker-container',
          html: `
            <div class="bridge-marker-wrapper">
              <svg class="bridge-marker-blue" width="24" height="34" viewBox="0 0 24 34" xmlns="http://www.w3.org/2000/svg">
                <path d="M12 0C5.373 0 0 5.373 0 12c0 8.5 12 22 12 22s12-13.5 12-22C24 5.373 18.627 0 12 0z" fill="#3388ff" stroke="white" stroke-width="2"/>
              </svg>
              <div class="bridge-marker-badge">${number}</div>
            </div>
          `,
          iconSize: [25, 45], // Width, Height to accommodate marker + badge
          iconAnchor: [12, 45], // Anchor at bottom center
          popupAnchor: [0, -45] // Popup appears above marker
        });

        const marker = L.marker([lat, lng], { icon }).addTo(map);
        
        // Create popup with bridge info
        const popupContent = `
          <div class="bridge-popup">
            <strong>Código:</strong> ${bridge.Codigo}<br/>
            <strong>Sector:</strong> ${bridge.Sector || 'N/A'}<br/>
            <strong>Avenida:</strong> ${bridge.Avenida || 'N/A'}<br/>
            <strong>Longitud:</strong> ${bridge['Longitud (m)'] || bridge.Longitud || 'N/A'}m
          </div>
        `;
        marker.bindPopup(popupContent);

        marker.on('click', () => {
          onBridgeClick(bridge);
        });

        return marker;
      };

      (window as any).removeBridgeMarker = (marker: any) => {
        if (marker && map) {
          map.removeLayer(marker);
        }
      };

      return () => {
        if (map) {
          map.remove();
        }
      };
    };

    // Try to use Leaflet from window first (loaded via script tag)
    if ((window as any).L) {
      initMap((window as any).L);
    } else {
      // Otherwise import dynamically
      import('leaflet').then((L) => {
        initMap(L.default || L);
      }).catch((error) => {
        console.error('Error loading Leaflet:', error);
      });
    }
  }, []);

  // Update markers function
  const updateMarkers = useCallback((L: any) => {
    if (!mapInstanceRef.current) return;
    
    // Clear existing markers
    markersRef.current.forEach((marker) => {
      if ((window as any).removeBridgeMarker) {
        (window as any).removeBridgeMarker(marker);
      }
    });
    markersRef.current.clear();

    // Add new markers
    bridges.forEach((bridge, index) => {
      if ((window as any).addBridgeMarker) {
        const marker = (window as any).addBridgeMarker(
          bridge.Latitude,
          bridge.Longitude,
          bridge,
          index + 1
        );
        if (marker) {
          markersRef.current.set(bridge.Codigo, marker);
        }
      }
    });

    // Fit bounds to show all bridges
    if (bridges.length > 0 && mapInstanceRef.current) {
      try {
        const bounds = L.latLngBounds(
          bridges.map((b: Bridge) => [b.Latitude, b.Longitude])
        );
        mapInstanceRef.current.fitBounds(bounds, { padding: [50, 50] });
      } catch (error) {
        console.error('Error fitting bounds:', error);
      }
    }
  }, [bridges]);

  // Update markers when bridges change
  useEffect(() => {
    if (!mapReady || !mapInstanceRef.current) return;
    
    // Wait a bit for map to be fully initialized
    const timer = setTimeout(() => {
      const L = (window as any).L;
      if (!L) {
        import('leaflet').then((leafletModule) => {
          const Leaflet = leafletModule.default || leafletModule;
          if (bridges.length > 0) {
            updateMarkers(Leaflet);
          }
        });
        return;
      }

      if (bridges.length > 0) {
        updateMarkers(L);
      }
    }, 500);

    return () => clearTimeout(timer);
  }, [bridges, mapReady, updateMarkers]);

  return <div ref={mapRef} className="bridge-map-container" style={{ width: '100%', height: '100%' }}></div>;
};

// Bridge Info Table Component
interface BridgeInfoTableProps {
  bridge: Bridge;
}

const BridgeInfoTable: React.FC<BridgeInfoTableProps> = ({ bridge }) => {
  // Format value for display
  const formatValue = (value: any): string => {
    if (value === null || value === undefined || value === '') {
      return 'N/A';
    }
    if (typeof value === 'number') {
      // Format numbers with proper decimals
      if (value % 1 === 0) {
        return value.toString();
      }
      return value.toFixed(2);
    }
    return String(value);
  };

  // Define the ordered list of fields to display
  const orderedFields = [
    'Codigo',
    'Código',
    'Provincia',
    'Sector',
    'Avenida',
    'Tramo de la avenida',
    'Tramo de la Avenida',
    'Longitud (m)',
    'Ancho (m)',
    'Ancho'
  ];

  // Get fields that exist in the bridge object, in the specified order
  const displayFields: string[] = [];
  const bridgeKeys = Object.keys(bridge);
  
  orderedFields.forEach(field => {
    // Find the actual key name from the bridge object (case-insensitive match)
    const actualKey = bridgeKeys.find(k => 
      k.toLowerCase() === field.toLowerCase() || k === field
    );
    if (actualKey && !displayFields.includes(actualKey)) {
      // Check if the value exists and is not empty
      const value = bridge[actualKey as keyof Bridge];
      if (value !== undefined && value !== null && value !== '') {
        displayFields.push(actualKey);
      }
    }
  });
  
  // Exclude "NO" and "Fecha" fields
  const excludeFields = ['NO', 'No', 'no', 'Fecha', 'fecha', 'Longitude', 'Latitude', 'longitude', 'latitude', 'Longitud'];
  const filteredFields = displayFields.filter(key => !excludeFields.includes(key));

  // Separate "Tipo de Estructura" if it exists
  const tipoEstructuraKey = 'Tipo de Estructura';
  const hasTipoEstructura = bridge['Tipo de Estructura'] && 
                            String(bridge['Tipo de Estructura']).trim() !== '' &&
                            String(bridge['Tipo de Estructura']).toLowerCase() !== 'n/a';

  // Split filteredFields into columns (up to 4 characteristics per column)
  const chunkSize = 4;
  const chunks: string[][] = [];
  for (let i = 0; i < filteredFields.length; i += chunkSize) {
    chunks.push(filteredFields.slice(i, i + chunkSize));
  }

  // Ensure we have at least 2 columns for proper layout
  while (chunks.length < 2) {
    chunks.push([]);
  }

  // Add "Tipo de Estructura" to the second column (index 1) as the last item
  if (hasTipoEstructura) {
    chunks[1].push(tipoEstructuraKey);
  } else {
    // If it doesn't exist, add it as N/A to the second column
    chunks[1].push(tipoEstructuraKey);
  }

  // Remove completely empty columns (only keep columns with data)
  const nonEmptyChunks = chunks.filter(chunk => chunk.length > 0);

  return (
    <div className="bridge-info-table-container-three-columns">
      {nonEmptyChunks.map((chunk, columnIndex) => (
        <div key={columnIndex} className="bridge-info-column">
          <table className="bridge-info-table">
            <thead>
              <tr>
                <th>Campo</th>
                <th>Valor</th>
              </tr>
            </thead>
            <tbody>
              {chunk.map((key) => {
                let value;
                if (key === tipoEstructuraKey) {
                  // Handle "Tipo de Estructura" specially
                  value = hasTipoEstructura ? bridge['Tipo de Estructura'] : 'N/A';
                } else {
                  value = bridge[key as keyof Bridge];
                }
                return (
                  <tr key={key}>
                    <td className="bridge-field-name">{key}</td>
                    <td className="bridge-field-value">
                      {formatValue(value)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
};

export default App;