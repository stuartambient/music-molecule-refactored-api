/* eslint-disable no-case-declarations */
import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { AgGridReact } from 'ag-grid-react'; // the AG Grid React Component
import { AllCommunityModule, ValidationModule, ModuleRegistry } from 'ag-grid-community';

// Register all Community features
ModuleRegistry.registerModules([AllCommunityModule, ValidationModule]);

import classNames from 'classnames';
import CustomLoadingOverlay from './CustomLoadingOverlay';
import CustomNoRowsOverlay from './CustomNoRowsOverlay';
import CustomToolPanel from './CustomToolPanel';
import { openChildWindow } from '../ChildWindows/openChildWindow';
import EditForm from './EditForm';
import { useColumnDefinitions } from './useTableDefinitions';
import { useColumnTypes } from './useColumnTypes';
import { themeQuartz } from 'ag-grid-community';
import useIpcEvent from '../../hooks/useIpcEvent';
import PlayButtonRenderer from './PlayButtonRenderer';
import RescanButtonRenderer from './RescanButtonRenderer';
import { reconcileTagSaveResult } from '../../utility/tagSaveResults.js';
import {
  createEditorRowOrder, editorCatalogTransaction, rebaseEditorUndos, combineEditorCatalogChanges,
  catalogRemovesTrack, discardRemovedTrackEdits
} from '../../utility/editorCatalogSync.js';
import { debounce } from './helper';
import { createEditorLoadReceipt } from '../../utility/editorLoadReceipt';
import './styles/AGGrid.css';
import { useTheme } from '../../editorThemeContext';
import { useAudio } from './audioContext.js';
import { tagEditReason, tagEditingFormat, tagEditingSummary, experimentalTagEditingHelp } from '../../../../shared/tagEditing.js';

const AGGrid = () => {
  const { stopRemovedTracks } = useAudio();
  /* const [originalData, setOriginalData] = useState(null); */
  // eslint-disable-next-line no-unused-vars, unused-imports/no-unused-vars
  const [gridReady, setGridReady] = useState(false);
  const [rowData, setRowData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [rootLoading, setRootLoading] = useState(false);
  const [rootLoadStatus, setRootLoadStatus] = useState(null);
  const [nodesSelected, setNodesSelected] = useState([]);
  const [numNodes, setNumNodes] = useState();
  const [isPanelVisible, setIsPanelVisible] = useState(true);
  const [isUndoAction, setIsUndoAction] = useState(false);
  const [isRedoAction, setIsRedoAction] = useState(false);
  const [hiddenColumns, setHiddenColumns] = useState([]);
  const [, setViewUpdate] = useState(false);

  const [tempFolder, setTempFolder] = useState(null);
  const [tagReport, setTagReport] = useState({ result: '', passed: [], failed: [] });
  const [pendingPictureEdit, setPendingPictureEdit] = useState({});

  const gridRef = useRef(null);
  const loadReceipt = useRef(null);
  const columnPreferencesReady = useRef(false);
  const rootSortPending = useRef(null);
  const rootLoadRows = useRef(null);
  const rootLoadVersion = useRef(0);
  const rootRequestId = useRef(null);
  const editorSelection = useRef(null);
  const rowOrder = useRef(createEditorRowOrder());
  const postSortRows = useCallback((event) => rowOrder.current.apply(event), []);
  const handleSortChanged = useCallback((event) => {
    rowOrder.current.reset();
    event.api.refreshClientSideRowModel('sort');
  }, []);
  const pendingCatalog = useRef([]);
  const [catalogPending, setCatalogPending] = useState(false);
  const [formatNotice, setFormatNotice] = useState('');
  const [editStopped, setEditStopped] = useState(0);
  const afterLoadingPaint = (callback) =>
    requestAnimationFrame(() => requestAnimationFrame(callback));
  const applyRootSort = (api) => {
    const rows = rootSortPending.current;
    if (!rows) return true;
    if (!api || !columnPreferencesReady.current || api.getGridOption('rowData') !== rows)
      return false;
    rootSortPending.current = null;
    api.applyColumnState({
      state: [{ colId: 'audiotrack', sort: 'asc', sortIndex: 0 }],
      defaultState: { sort: null, sortIndex: null }
    });
    return true;
  };

  if (!loadReceipt.current)
    loadReceipt.current = createEditorLoadReceipt(
      (requestId) => window.tagEditApi.tagDataLoaded(requestId),
      (callback) => requestAnimationFrame(callback),
      (rows) => {
        if (rootLoadRows.current !== rows) return;
        rootLoadRows.current = null;
        setRootLoadStatus((current) => current ? { ...current, count: rows.length, phase: 'loaded' } : current);
        setRootLoading(false);
        setLoading(false);
      }
    );
  useEffect(() => () => {
    rootLoadVersion.current++;
    rootLoadRows.current = null;
    loadReceipt.current.reset();
  }, []);
  const submittedUndos = useRef(new Set());
  const tagSaveInProgress = useRef(false);
  const [undos, setUndos] = useState([]);
  const [redos, setRedos] = useState([]);

  const persistColumnStateDebouncedRef = useRef(null);

  const persistColumnState = useCallback(() => {
    const api = gridRef.current?.api;
    if (!api || !columnPreferencesReady.current) return;

    const state = api.getColumnState().filter((c) => c.colId !== 'status');

    /*     const errorCol = params.columnApi.getColumn('error');
    if (!errorCol) return;

    const isErrorVisible = errorCol.isVisible();
    params.columnApi.setColumnVisible('rescan', isErrorVisible); */

    window.tagEditApi.savePreferences({
      grids: {
        tagEdit: {
          columns: state
        }
      }
    });
  }, []);

  if (!persistColumnStateDebouncedRef.current) {
    persistColumnStateDebouncedRef.current = debounce(persistColumnState, 300);
  }

  const persistColumnStateDebounced = useCallback(() => {
    persistColumnStateDebouncedRef.current();
  }, []);

  /* const isSyncingRef = useRef(false); */

  const { theme } = useTheme();
  /*   const failedIds = useMemo(() => tagReport?.failed?.map((item) => item.id) || [], [tagReport]);
  const failedErrorMap = useMemo(() => {
    return new Map(tagReport.failed.map(({ id, error }) => [id, error || 'Unknown error']));
  }, [tagReport]); */

  const FILTER_CONTEXT_MENU_COLS = ['audiotrack', 'album', 'performers'];

  const tableColumns = useColumnDefinitions();
  const columnDefs = useMemo(() => tableColumns.map((column) => {
    // Allow text selection/copying; the column's valueSetter rejects path changes.
    if (column.colId === 'audiotrack') return { ...column, editable: true,
      tooltipValueGetter: ({ data }) => tagEditReason(data) ||
        (tagEditingFormat(data?.audiotrack).experimental ? experimentalTagEditingHelp : data?.audiotrack) };
    if (column.editable === false || !column.field) return column;
    return { ...column, editable: (params) => !tagEditReason(params.data) &&
      (typeof column.editable === 'function' ? column.editable(params) : column.editable !== false) };
  }), [tableColumns]);
  const columnTypes = useColumnTypes();
  const components = useMemo(
    () => ({ playButtonRenderer: PlayButtonRenderer, rescanButtonRenderer: RescanButtonRenderer }),
    []
  );

  const insertData = (data) => {
    setRowData(data);
  };

  const handleSendToChild = (e) => {
    const isRoot = e.listType === 'root-tracks';
    if (!e.loadError) {
      rowOrder.current.reset();
      pendingCatalog.current = [];
      setCatalogPending(false);
      editorSelection.current = e.selection || (e.root ? { listType: e.listType, value: e.root } : null);
    }
    if (e.loadError) {
      if (e.requestId !== rootRequestId.current) return;
      rootLoadVersion.current++;
      rootLoadRows.current = null;
      rootSortPending.current = null;
      loadReceipt.current.reset();
      setRootLoadStatus({ root: e.root, phase: 'error', error: e.loadError });
      return;
    }
    rootLoadVersion.current++;
    const version = rootLoadVersion.current;
    rootSortPending.current = null;
    rootLoadRows.current = null;
    rootRequestId.current = isRoot ? e.requestId : null;
    setLoading(isRoot);
    setRootLoading(isRoot);
    if (isRoot) gridRef.current?.api?.setGridOption('animateRows', false);
    if (e.loading) {
      loadReceipt.current.reset();
      setRootLoadStatus({ root: e.root, count: e.count, phase: 'loading' });
      afterLoadingPaint(() => {
        if (e.requestId && rootLoadVersion.current === version)
          window.tagEditApi.tagLoadStarted(e.requestId);
      });
      return;
    }
    const rows = Array.isArray(e.results) ? e.results : [];
    rootLoadRows.current = isRoot ? rows : null;
    rootSortPending.current = isRoot ? rows : null;
    setRootLoadStatus(isRoot ? { root: e.root, count: rows.length, phase: 'loading' } : null);
    loadReceipt.current.receive(e.requestId, rows);
    if (isRoot) {
      // Paint the exact count before handing a large result to the grid.
      afterLoadingPaint(() => {
        if (rootLoadVersion.current !== version) return;
        insertData(rows);
        const api = gridRef.current?.api;
        if (api && api.getGridOption('rowData') === rows && applyRootSort(api))
          loadReceipt.current.applied(rows);
      });
    } else insertData(rows);
  };

  const handleClearTable = () => {
    resetAudio();
    rowOrder.current.reset();
    pendingCatalog.current = [];
    setCatalogPending(false);
    editorSelection.current = null;
    rootLoadVersion.current++;
    rootRequestId.current = null;
    rootLoadRows.current = null;
    setRootLoadStatus(null);
    setRootLoading(false);
    rootSortPending.current = null;
    loadReceipt.current.reset();
    setRowData([]);
    setLoading(true);
  };

  useIpcEvent('send-to-child', handleSendToChild, 'tagEditApi');
  useIpcEvent('reset-table', handleClearTable, 'tagEditApi');

  // Register the data subscription before notifying main that this renderer is ready.
  useEffect(() => {
    window.tagEditApi.childReady();
  }, []);

  /*   useEffect(() => {
    const handleView = () => {
      if (!gridRef.current || !tagReport?.trackIds?.length) return;

      const updates = tagReport.trackIds.map((track_id, index) => ({
        track_id,
        viewOrder: index + 1
      }));

      console.log('updates: ', updates);

      gridRef.current.api.applyTransaction({ update: updates });

      gridRef.current.api.applyColumnState({
        state: [{ colId: 'viewOrder', sort: 'asc' }],
        defaultState: { sort: null }
      });

      gridRef.current.api.ensureIndexVisible(0, 'top');
    };
    if (viewUpdate && tagReport) {
      console.log('tag report: ', tagReport);
      handleView();
    }
  }, [tagReport, viewUpdate]); */

  const myTheme = useMemo(() => {
    return themeQuartz.withParams({
      spacing: 12,
      fontSize: 16,
      headerFontWeight: 600,
      browserColorScheme: theme,
      backgroundColor: 'var(--ui-surface)',
      foregroundColor: 'var(--ui-text)',
      headerBackgroundColor: 'var(--ui-raised)',
      headerTextColor: 'var(--ui-text)',
      oddRowBackgroundColor: 'var(--ui-raised)',
      borderColor: 'var(--ui-border)',
      headerColumnResizeHandleColor: 'var(--ui-text)',
      accentColor: 'var(--ui-accent)',
      checkboxUncheckedBorderColor: 'var(--ui-border)',
      checkboxCheckedBackgroundColor: 'var(--ui-accent)',
      checkboxCheckedBorderColor: 'var(--ui-accent)',
      checkboxCheckedShapeColor: 'var(--ui-on-accent)',
      checkboxIndeterminateBackgroundColor: 'var(--ui-accent)',
      checkboxIndeterminateBorderColor: 'var(--ui-accent)',
      checkboxIndeterminateShapeColor: 'var(--ui-on-accent)',
      rowHoverColor: 'var(--ui-hover)',
      selectedRowBackgroundColor: 'var(--ui-selection)',
      rangeSelectionBorderColor: 'var(--ui-focus)',
      inputBackgroundColor: 'var(--ui-input)',
      inputTextColor: 'var(--ui-text)',
      inputBorder: { color: 'var(--ui-border)' }
    });
  }, [theme]);

  const resetAudio = () => {
    const event = new Event('resetAudio');
    window.dispatchEvent(event);
  };

  useEffect(() => {
    return () => {
      resetAudio();
    };
  }, []);

  const getRowId = useMemo(() => (params) => params.data.track_id, []);

  function onFilterContextMenu(e) {
    e.preventDefault();

    if (!(e.target instanceof HTMLInputElement)) return;

    e.preventDefault();

    window.tagEditApi.showContextMenu({}, 'tag-context-menu');
  }

  useEffect(() => {
    console.log('undos: ', undos);
  }, [undos]);

  useEffect(() => {
    if (rowData && rowData.length > 0) {
      resetAudio();
      setUndos([]);
      setRedos([]);
      setNodesSelected([]);
    }
  }, [rowData]);

  useEffect(() => {
    setNumNodes(nodesSelected.length);
  }, [nodesSelected]);

  const onGridReady = async (params) => {
    gridRef.current.api = params.api; // Attach the grid API to the ref
    /*  const columnState = gridRef.current.api.getColumnState();
    const hiddenCols = columnState.filter((col) => !col.hide);
    console.log('hiddenCols: ', hiddenCols); */
    setGridReady(true);

    let prefs;
    try {
      prefs = await window.tagEditApi.getPreferencesSync();
    } catch (error) {
      console.error('Could not restore tag editor column preferences:', error);
    }
    if (params.api.isDestroyed()) return;

    const state = prefs?.grids?.tagEdit?.columns;

    console.log('state: ', state);

    if (state?.length) {
      params.api.applyColumnState({
        // Older saved layouts leave preview controls in the scrolling columns.
        state: state.map(column =>
          column.colId === 'playing' ? { ...column, pinned: 'left' } : column
        ),
        applyOrder: true
      });
    }
    columnPreferencesReady.current = true;
    if (applyRootSort(params.api))
      loadReceipt.current.applied(params.api.getGridOption('rowData'));
    queueMicrotask(() => {
      syncHiddenColumns();
    });

    params.api.addEventListener('filterOpened', (e) => {
      /* if (e.column?.getColId() !== 'audiotrack') return;
       */
      const colId = e.column?.getColId();
      if (!colId || !FILTER_CONTEXT_MENU_COLS.includes(colId)) return;
      // Let the popup render
      requestAnimationFrame(() => {
        const filterGui = document.querySelector('.ag-filter');
        if (!filterGui) return;

        // Avoid double-binding
        if (filterGui.__hasContextMenu) return;
        filterGui.__hasContextMenu = true;

        filterGui.addEventListener('contextmenu', onFilterContextMenu);

        /* filterGui.addEventListener('contextmenu', onFilterContextMenu); */
      });
    });
  };

  /*   useEffect(() => {
    if (tagReport?.failed?.length && gridRef.current?.api) {
      gridRef.current.api.setFilterModel(null);
      gridRef.current.api.applyColumnState({
        state: [{ colId: 'failedSort', sort: 'asc' }],
        defaultState: { sort: null } // clears previous sorts
      });
      gridRef.current.api.ensureIndexVisible(0, 'top', { animated: true });
    }
  }, [tagReport]); */

  const selectedNodesImagePicker = useCallback(() => {
    let artist, title /* , path */;
    let paths = [];
    const mismatchedNodes = [];

    const nodes = gridRef.current.api.getSelectedNodes();

    nodes.forEach((node, index) => {
      const { albumArtists, performers, album, audiotrack } = node.data;
      const currentArtist = (albumArtists || performers || '').trim();
      const currentAlbum = (album || '').trim();

      if (index === 0) {
        artist = currentArtist;
        title = currentAlbum;
      }

      if (artist === currentArtist && title === currentAlbum) {
        paths.push(audiotrack);
      } else {
        console.error('Artist or album mismatch detected!');
        mismatchedNodes.push(node);
      }
    });

    if (mismatchedNodes.length) {
      console.error('Mismatched nodes detected:', mismatchedNodes);
    }

    return { artist, title, path: paths };
  }, []);


  useIpcEvent(
    'context-menu-command',
    (values) => {
      let artist, title, path;
      const { type, params } = values;

      if (type === 'single-track') {
        artist = params.artist;
        title = params.album;
        path = params.path;
      } else if (type === 'search-folder-single') {
        setTempFolder(params.path);
        return;
      }

      openChildWindow('cover-search-alt-tags', 'cover-search-alt-tags', {
        artist,
        title,
        path,
        type
      });
    },
    'tagEditApi'
  );

  const applyEditorTransaction = useCallback((transaction) => {
    const api = gridRef.current?.api;
    if (!api || !Object.values(transaction).some((rows) => rows.length)) return;
    stopRemovedTracks((transaction.remove || []).map((row) => row.audiotrack));
    rowOrder.current.capture(api);
    rowOrder.current.forget(transaction.remove || []);
    api.applyTransaction(transaction);
  }, [stopRemovedTracks]);

  const synchronizeCatalog = useCallback(() => {
    const api = gridRef.current?.api;
    if (!api || loading || tagSaveInProgress.current || api.getEditingCells().length) return;
    const changes = pendingCatalog.current.length
      ? [combineEditorCatalogChanges(pendingCatalog.current)] : [];
    pendingCatalog.current = [];
    let edits = undos;
    for (const change of changes) {
      const current = [];
      api.forEachNode((node) => current.push(node.data));
      edits = rebaseEditorUndos(discardRemovedTrackEdits(edits, change), change.rows);
      const { transaction, deferred } = editorCatalogTransaction(current, change, edits, editorSelection.current);
      applyEditorTransaction(transaction);
      if (deferred.rows.length || deferred.removedPaths.length) pendingCatalog.current.push(deferred);
    }
    if (changes.length) {
      setUndos(edits);
      setRedos((current) => changes.reduce(discardRemovedTrackEdits, current));
      let count = 0;
      api.forEachNode(() => count++);
      setRootLoadStatus((status) => status?.phase === 'loaded' ? { ...status, count } : status);
    }
    setCatalogPending(pendingCatalog.current.length > 0);
  }, [undos, loading, applyEditorTransaction]);

  useIpcEvent('catalog-rows-changed', (change) => {
    stopRemovedTracks(change.removedPaths, change.platform);
    const api = gridRef.current?.api;
    if (api?.getEditingCells().some((cell) =>
      catalogRemovesTrack(api.getDisplayedRowAtIndex(cell.rowIndex)?.data.audiotrack, change)))
      api.stopEditing(true);
    pendingCatalog.current.push(change);
    synchronizeCatalog();
  }, 'tagEditApi');
  useEffect(() => {
    if (pendingCatalog.current.length) synchronizeCatalog();
  }, [synchronizeCatalog, editStopped]);

  const handleTagUpdateStatus = (val) => {
    console.log('handleTagUpdateStatus hit');
    const gridApi = gridRef.current?.api;
    if (Array.isArray(val.res?.files)) {
      if (pendingCatalog.current.length)
        pendingCatalog.current = [combineEditorCatalogChanges([
          ...pendingCatalog.current,
          { rows: val.res.files, removedPaths: [], platform: pendingCatalog.current.at(-1).platform }
        ])];
      const { rows } = reconcileTagSaveResult(undos, submittedUndos.current, val);
      applyEditorTransaction({
        update: rows.filter((file) => gridApi?.getRowNode(file.track_id))
      });
    }
    if (val.passed?.length) {
      setUndos((current) => reconcileTagSaveResult(current, submittedUndos.current, val).remaining);
      setRedos((current) => reconcileTagSaveResult(current, new Set(), val).remaining);
    }
  };

  const flashRow = (nodeIndex) => {
    // pick fourth and fifth row at random
    // flash whole row, so leave column selection out
    const rowNode1 = gridRef.current.api.getDisplayedRowAtIndex(nodeIndex);
    // flash whole row, so leave column selection out
    gridRef.current.api.flashCells({ rowNodes: [rowNode1] });
  };

  const handleUpdatedRow = (result) => {
    const gridApi = gridRef.current?.api;
    if (!gridApi) return;
    const row = gridApi.getRowNode(result.id);
    if (result.status === 'starting') {
      if (row?.rowIndex != null) flashRow(row.rowIndex);
      return;
    }

    if (result.rescanned?.track_id) {
      const { rows } = reconcileTagSaveResult(undos, new Set(), { res: { files: [result.rescanned] } });
      applyEditorTransaction({ update: rows });
    } else if (row && result.error) {
      row.setDataValue('error', result.error);
    }
  };

  useIpcEvent('updated-tags', handleTagUpdateStatus, 'tagEditApi');
  useIpcEvent('rescanned-track', handleUpdatedRow, 'tagEditApi');

  useEffect(() => {
    if (tempFolder) {
      window.tagEditApi.selectImageFromFolder(tempFolder, true);
    }
  }, [tempFolder]);

  useEffect(() => {
    if (pendingPictureEdit?.track_id && pendingPictureEdit?.newValue && gridRef.current?.api) {
      const node = gridRef.current.api.getRowNode(pendingPictureEdit.track_id);
      if (node && !tagEditReason(node.data)) {
        node.setDataValue('picture-location', pendingPictureEdit.newValue);
      }
      setPendingPictureEdit(null); // clear after applying
    }
  }, [pendingPictureEdit]);

  const syncHiddenColumns = () => {
    const api = gridRef.current?.api;
    if (!api) return;

    setHiddenColumns(api.getColumnState());
  };

  /*   const syncRescanPosition = useCallback((params) => {
    // --- HARD STOP: prevent recursion ---
    if (isSyncingRef.current) return;

    // only respond when user moved "error"
    const movedColId = params.column?.getColId?.();
    if (movedColId !== 'error') return;

    const api = params.api;

    const cols = api.getAllDisplayedColumns();
    const errorIdx = cols.findIndex((c) => c.getColId() === 'error');
    const rescanIdx = cols.findIndex((c) => c.getColId() === 'rescan');

    if (errorIdx === -1 || rescanIdx === -1) return;

    const desiredIdx = Math.max(0, errorIdx - 1);

    // already correct
    if (rescanIdx === desiredIdx) return;

    isSyncingRef.current = true;
    try {
      api.moveColumnByIndex(rescanIdx, desiredIdx);
    } finally {
      setTimeout(() => {
        isSyncingRef.current = false;
      }, 0);
    }
  }, []); */

  const handleRescanColumn = useCallback((params) => {
    // Use Grid API, not columnApi
    const errorCol = params.api.getColumn('error'); // colId or field
    if (!errorCol) return;

    const isErrorVisible = errorCol.isVisible();

    // Grid API method (Column API migrated)
    params.api.setColumnsVisible(['rescan'], isErrorVisible);
  }, []);

  const handleForSubmit = (values) => {
    if (nodesSelected.length > 1) return;
    setPendingPictureEdit((prev) => {
      if (!prev?.track_id) return prev;
      return { ...prev, newValue: values.tempFile };
    });
  };

  const handleImageFolder = (values) => {
    setPendingPictureEdit((prev) => {
      if (!prev?.track_id) return prev;
      return { ...prev, newValue: values };
    });
  };

  useIpcEvent('for-submit-form', handleForSubmit, 'tagEditApi');
  useIpcEvent('save-image-folder', handleImageFolder, 'tagEditApi');

  const togglePanelVisibility = () => {
    setIsPanelVisible(!isPanelVisible);
  };

  const handleColumnPanel = (e) => {
    const gridApi = gridRef.current?.api;
    if (!gridApi) return;
    const { name: colId, checked } = e.target;
    console.log('handleColumnPanel:', colId, checked);

    gridApi.setColumnsVisible([colId], checked);
  };

  const handleMultiRowUpdate = (multiRowChanges) => {
    /* console.log('multirode changes: ', multiRowChanges); */
    const nodeMap = new Map();
    gridRef.current.api.forEachNodeAfterFilterAndSort((node) => {
      if (node.id != null) {
        nodeMap.set(node.id, node);
      }
    });

    multiRowChanges.forEach((edit) => {
      const node = nodeMap.get(edit.rowId);
      if (!node || tagEditReason(node.data)) return;

      switch (edit.newValue) {
        case 'true':
          node.setDataValue(edit.field, 1);
          break;
        case 'false':
          node.setDataValue(edit.field, 0);
          break;
        default:
          node.setDataValue(edit.field, edit.newValue);
      }
    });

    gridRef.current.api.refreshCells({ force: true });
  };

  const handleCellValueChanged = useCallback(
    (event) => {
      rowOrder.current.capture(event.api);
      if (event.colDef.field === 'error') {
        return;
      }
      if (!isUndoAction && !isRedoAction) {
        const { api, node, colDef } = event;
        if (node.data.error) {
          return;
        }

        /*   if (event.colDef.field === 'audiotrack') {
          return;
        } */
        const change = {
          rowId: node.id,
          field: event.colDef.field,
          audiotrack: event.data.audiotrack,
          newValue: event.newValue === '-' ? '-' : event.newValue,
          oldValue: event.oldValue
        };

        setUndos((prevUndos) => [...prevUndos, change]);

        api.flashCells({
          rowNodes: [node],
          columns: [colDef.field],
          flashDuration: 200,
          fadeDuration: 500
        });
      } else {
        setIsUndoAction(false);
        setIsRedoAction(false);
      }
    },
    [isUndoAction, isRedoAction]
  );

  const onSelectionChanged = useCallback(() => {
    const selectedNodes = gridRef.current.api.getSelectedNodes();
    if (selectedNodes.length > 1) {
      setNodesSelected(selectedNodes);
    } else {
      setNodesSelected([]);
    }
  }, []);

  const handleUndoLastEdit = () => {
    if (undos.length === 0) return;
    setIsUndoAction(true);

    // Push this last edit into the redo stack
    const newUndos = [...undos];
    const lastEdit = newUndos.pop();

    setUndos(newUndos);

    const newRedos = [
      ...redos,
      {
        rowId: lastEdit.rowId,
        field: lastEdit.field,
        audiotrack: lastEdit.audiotrack,
        oldValue: lastEdit.newValue,
        newValue: lastEdit.oldValue
      }
    ];
    setTimeout(() => setRedos(newRedos));

    const rowNode = gridRef.current.api.getRowNode(lastEdit.rowId);
    rowNode.setDataValue(lastEdit.field, lastEdit.oldValue);
  };

  const handleRedoLastEdit = () => {
    if (redos.length === 0) return;
    setIsRedoAction(true);

    const newRedos = [...redos];
    const lastRedo = newRedos.pop();
    setRedos(newRedos);

    const newUndos = [
      ...undos,
      {
        rowId: lastRedo.rowId,
        field: lastRedo.field,
        audiotrack: lastRedo.audiotrack,
        oldValue: lastRedo.newValue,
        newValue: lastRedo.oldValue
      }
    ];
    setUndos(newUndos);

    const rowNode = gridRef.current.api.getRowNode(lastRedo.rowId);
    rowNode.setDataValue(lastRedo.field, lastRedo.oldValue);
  };

  const handleCancel = () => {
    gridRef.current.api.undoCellEditing();
  };

  const updateTags = async (arr) => {
    if (tagSaveInProgress.current) return;
    tagSaveInProgress.current = true;
    submittedUndos.current = new Set(undos);
    try {
      await window.tagEditApi.updateTags(arr);
    } finally {
      tagSaveInProgress.current = false;
      setEditStopped((version) => version + 1);
    }
  };

  const handleGridMenu = (e) => {
    switch (e.target.id) {
      case 'cancel-all':
        return handleCancel();
      case 'save-all':
        if (undos.length === 0) return;

        const updatesByRow = undos.reduce((acc, undo) => {
          if (!acc[undo.rowId]) {
            acc[undo.rowId] = { id: undo.audiotrack, track_id: undo.rowId, changes: {} };
          }
          acc[undo.rowId].changes[undo.field] = undo.newValue;

          return acc;
        }, {});
        const saveAll = Object.values(updatesByRow).map((row) => ({
          id: row.id,
          track_id: row.track_id,
          updates: row.changes
        }));
        return updateTags(saveAll);
      case 'undo-last':
        return handleUndoLastEdit();
      case 'redo-last':
        return handleRedoLastEdit();
      case 'deselect-all':
        return deselectAll();
      default:
        return;
    }
  };

  const defaultColDef = useMemo(
    () => ({ resizable: true, sortable: true, editable: (params) => !tagEditReason(params.data) }),
    []
  );

  const rowSelectionConfig = useMemo(
    () => ({ enableClickSelection: false, enableSelectionWithoutKeys: true, mode: 'multiRow' }),
    []
  );

  /*   const updateHiddenColumns = useCallback(() => {
    if (!gridRef.current.api.getColumns()) return;
    const hiddenCols = gridRef.current.api.getColumns().filter((col) => !col.isVisible());
    setHiddenColumns(hiddenCols.map((col) => col.getColId()));
  }, [gridRef]); */

  const onRowClicked = useCallback((event) => {
    if (event.ctrlKey || event.metaKey) {
      event.node.setSelected(!event.node.isSelected());
    }
  }, []);

  const handleCellContextMenu = useCallback((params) => {
    params.event.preventDefault();
    const allowedColumns = ['pictures', 'picture-location'];
    /* console.log('column: ', params.column.getColId()); */
    if (!allowedColumns.includes(params.column.getColId())) {
      return window.tagEditApi.showContextMenu({}, 'tag-context-menu');
    }
    setPendingPictureEdit({ track_id: params.data.track_id, newValue: null });
    const album = params.data.album ? params.data.album : '';
    const artist = params.data.albumArtists
      ? params.data.albumArtists
      : params.data.performers
        ? params.data.performers
        : '';
    const path = params.data.audiotrack;
    window.tagEditApi.showContextMenu({ artist, album, path }, 'picture');
  }, []);

  /*   const onColumnVisible = useCallback(() => {
    if (gridRef.current?.api) {
      updateHiddenColumns(gridRef.current.api);
    }
  }, [updateHiddenColumns]); */

  useEffect(() => {
    if (!tagReport || !tagReport.failed?.length) return;

    const interval = setInterval(() => {
      const columnApi = gridRef.current?.columnApi;
      const columnState = columnApi?.getColumnState();
      /* console.log('---------> ', columnState); */
      const failedSortColExists = columnState?.some((col) => col.colId === 'failedSort');

      if (failedSortColExists) {
        columnApi.applyColumnState({
          state: [{ colId: 'failedSort', sort: 'asc' }],
          defaultState: { sort: null }
        });
        clearInterval(interval);
      }
    }, 50);

    return () => clearInterval(interval);
  }, [tagReport]);

  /*   const rowClassRules = useMemo(() => {
    return {
      'row-failed': (params) => {
        return failedIds.includes(params.data.audiotrack);
      }
    };
  }, [failedIds]); */

  const deselectAll = useCallback(() => {
    gridRef.current.api.deselectAll();
    setNodesSelected([]);
  }, []);

  const rootCountLabel = Number.isInteger(rootLoadStatus?.count)
    ? `${rootLoadStatus.count.toLocaleString()} ${rootLoadStatus.count === 1 ? 'track' : 'tracks'}`
    : 'tracks';
  const rootSummaryText = rootLoadStatus?.phase === 'loaded'
    ? `${rootCountLabel} loaded`
    : rootLoadStatus?.phase === 'error' ? 'Could not load tracks' : `Loading ${rootCountLabel}…`;

  const gridClassName = classNames('gridWrapper', {
    'no-panel': !isPanelVisible,
    'two-column': numNodes > 1
  });

  const editFormClassname = classNames(`edit-form ${theme}`, {
    'no-panel': !isPanelVisible,
    hidden: numNodes <= 1
  });

  return (
    <>
      <CustomToolPanel
        onChange={handleColumnPanel}
        /* setAllColumnsVisible={setAllColumnsVisible} */
        onClick={handleGridMenu}
        nodesSelected={nodesSelected}
        hiddenColumns={hiddenColumns}
        isPanelVisible={isPanelVisible}
        togglePanelVisibility={togglePanelVisibility}
        undos={undos.length}
        tagReport={tagReport}
        setTagReport={setTagReport}
        setUndos={setUndos}
        setViewUpdate={setViewUpdate}
      />

      {nodesSelected.length > 1 && (
        <div className={editFormClassname}>
          <EditForm
            handleCellContextMenu={handleCellContextMenu}
            onUpdate={handleMultiRowUpdate}
            nodesSelected={nodesSelected}
            hiddenColumns={hiddenColumns}
            getSelectedNodes={selectedNodesImagePicker}
          />
        </div>
      )}

      <div
        className={classNames(gridClassName, { 'root-load-pending': rootLoading })}
        aria-busy={loading && rootLoadStatus?.phase !== 'error'}
        style={{ width: '100%', height: '100%' }}
      >
        {rootLoadStatus?.root && (
          <div className="root-grid-summary" role="status" aria-live="polite">
            <span className="root-grid-location" title={rootLoadStatus.root}>{rootLoadStatus.root}</span>
            <span aria-hidden="true">·</span>
            <span className="root-grid-count">{rootSummaryText}</span>
          </div>
        )}
        {formatNotice && (
          <div className="root-grid-summary" role="note" title={experimentalTagEditingHelp}>
            {formatNotice}
          </div>
        )}
        {catalogPending && (
          <div className="root-grid-summary" role="status">
            Catalog changes are waiting for unfinished edits. Save or undo those edits to synchronize.
          </div>
        )}
        <div className="tag-editor-grid-area">
        <AgGridReact
          ref={gridRef}
          /*  debug={true} */
          rowData={rowData}
          columnDefs={columnDefs}
          defaultColDef={defaultColDef}
          onSelectionChanged={onSelectionChanged}
          columnTypes={columnTypes}
          components={components}
          getRowId={getRowId}
          theme={myTheme}
          onGridReady={onGridReady}
          onRowDataUpdated={(event) => {
            const rows = [];
            event.api.forEachNode((node) => rows.push(node.data));
            setFormatNotice(tagEditingSummary(rows));
            if (applyRootSort(event.api) && columnPreferencesReady.current)
              loadReceipt.current.applied(event.api.getGridOption('rowData'));
          }}
          rowSelection={rowSelectionConfig}
          autoSizeStrategy="fitCellContents"
          onCellValueChanged={handleCellValueChanged}
          postSortRows={postSortRows}
          onSortChanged={handleSortChanged}
          onCellEditingStopped={() => setEditStopped((version) => version + 1)}
          onColumnMoved={(event) => {
            if (event.finished) persistColumnState();
          }}
          onColumnVisible={(params) => {
            syncHiddenColumns();
            persistColumnStateDebounced();
            handleRescanColumn(params);
          }}
          onColumnResized={persistColumnStateDebounced}
          onColumnPinned={persistColumnState}
          undoRedoCellEditing={false}
          rowDragManaged={true}
          rowDragMultiRow={true}
          onRowClicked={onRowClicked}
          animateRows={!rootLoading}
          loading={loading}
          loadingOverlayComponent={CustomLoadingOverlay}
          loadingOverlayComponentParams={rootLoadStatus || undefined}
          noRowsOverlayComponent={() => <CustomNoRowsOverlay />}
          maintainColumnOrder={true}
          headerHeight={50}
          accentedSort={true}
          multiSortKey="ctrl"
          suppressMaintainUnsortedOrder={true}
          onCellContextMenu={handleCellContextMenu}
          /* rowClassRules={rowClassRules} */
        />
        </div>
      </div>
    </>
  );
};

export default AGGrid;
