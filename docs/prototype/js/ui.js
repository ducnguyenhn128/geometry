/**
 * GeoDraw - UI Controller
 * Quản lý giao diện người dùng, toolbar, panels, modals
 */

class UIController {
    constructor(app) {
        this.app = app;
        this.scene = app.scene;
        this.canvas = app.canvas;
        this.overlayCtx = app.overlayCtx;
        
        // State
        this.currentTool = 'select';
        this.isDrawing = false;
        this.dragStart = { x: 0, y: 0 };
        this.lastMouse = { x: 0, y: 0 };
        this.hoveredObject = null;
        this.selectionBox = null;
        
        // Polygon creation mode
        this.polygonPoints = [];
        
        // Angle creation mode (3 clicks)
        this.angleClickStage = 0;
        this.anglePoints = [];
        
        // Initialize DOM elements
        this.initElements();
        this.bindEvents();
        this.updateToolUI();
        this.updateLayerList();
        this.updateStatusBar();
    }
    
    // =========================================
    // DOM Elements
    // =========================================
    initElements() {
        // Tool buttons
        this.toolButtons = document.querySelectorAll('.tool-btn');
        this.undoBtn = document.getElementById('undoBtn');
        this.redoBtn = document.getElementById('redoBtn');
        this.gridToggle = document.getElementById('gridToggle');
        this.snapToggle = document.getElementById('snapToggle');
        this.exportTikzBtn = document.getElementById('exportTikzBtn');
        this.exportPngBtn = document.getElementById('exportPngBtn');
        this.exportSvgBtn = document.getElementById('exportSvgBtn');
        
        // Zoom controls
        this.zoomInBtn = document.getElementById('zoomIn');
        this.zoomOutBtn = document.getElementById('zoomOut');
        this.zoomResetBtn = document.getElementById('zoomReset');
        this.zoomLevel = document.getElementById('zoomLevel');
        
        // Panels
        this.leftSidebar = document.getElementById('leftSidebar');
        this.rightSidebar = document.getElementById('rightSidebar');
        this.leftPanelToggle = document.getElementById('leftPanelToggle');
        this.rightPanelToggle = document.getElementById('rightPanelToggle');
        this.layerList = document.getElementById('layerList');
        this.addLayerBtn = document.getElementById('addLayerBtn');
        this.propertyPanel = document.getElementById('propertyPanel');
        
        // TikZ panel
        this.tikzCode = document.getElementById('tikzCode');
        this.copyTikzBtn = document.getElementById('copyTikzBtn');
        this.downloadTexBtn = document.getElementById('downloadTexBtn');
        this.compileTikzBtn = document.getElementById('compileTikzBtn');
        this.optStandalone = document.getElementById('optStandalone');
        this.optComments = document.getElementById('optComments');
        this.optColors = document.getElementById('optColors');
        this.optGrid = document.getElementById('optGrid');
        
        // Export modal
        this.exportModal = document.getElementById('exportModal');
        this.closeModal = document.getElementById('closeModal');
        this.cancelExport = document.getElementById('cancelExport');
        this.confirmCopy = document.getElementById('confirmCopy');
        this.confirmDownload = document.getElementById('confirmDownload');
        this.exportPreview = document.getElementById('exportPreview');
        
        // Export options
        this.expStandalone = document.getElementById('expStandalone');
        this.expPreamble = document.getElementById('expPreamble');
        this.expComments = document.getElementById('expComments');
        this.expColors = document.getElementById('expColors');
        this.expGrid = document.getElementById('expGrid');
        this.expCoords = document.getElementById('expCoords');
        
        // Status bar
        this.statusMessage = document.getElementById('statusMessage');
        this.objectCount = document.getElementById('objectCount');
        this.selectedCount = document.getElementById('selectedCount');
        this.gridSizeEl = document.getElementById('gridSize');
        this.canvasSizeEl = document.getElementById('canvasSize');
        this.coordDisplay = document.getElementById('coordDisplay');
        
        // Context menu
        this.contextMenu = document.getElementById('contextMenu');
        
        // Canvas - use the overlay canvas for event handling
        this.canvas = this.app.overlayCanvas;
        
        // Tooltip
        this.tooltip = document.createElement('div');
        this.tooltip.className = 'tooltip';
        document.body.appendChild(this.tooltip);
    }
    
    // =========================================
    // Event Binding
    // =========================================
    bindEvents() {
        // Tool selection
        this.toolButtons.forEach(btn => {
            btn.addEventListener('click', (e) => {
                const tool = btn.dataset.tool;
                this.setTool(tool);
            });
        });
        
        // Undo/Redo
        this.undoBtn.addEventListener('click', () => this.app.undo());
        this.redoBtn.addEventListener('click', () => this.app.redo());
        
        // Grid/Snap toggles
        this.gridToggle.addEventListener('click', () => this.toggleGrid());
        this.snapToggle.addEventListener('click', () => this.toggleSnap());
        
        // Export
        this.exportTikzBtn.addEventListener('click', () => this.openExportModal());
        this.exportPngBtn.addEventListener('click', () => this.exportPNG());
        this.exportSvgBtn.addEventListener('click', () => this.exportSVG());
        
        // Zoom
        this.zoomInBtn.addEventListener('click', () => this.app.zoom(1.2));
        this.zoomOutBtn.addEventListener('click', () => this.app.zoom(0.8));
        this.zoomResetBtn.addEventListener('click', () => this.app.zoomReset());
        
        // Panel toggles
        this.leftPanelToggle.addEventListener('click', () => this.toggleLeftPanel());
        this.rightPanelToggle.addEventListener('click', () => this.toggleRightPanel());
        
        // Layer list
        this.addLayerBtn.addEventListener('click', () => this.addLayer());
        
        // TikZ panel
        this.copyTikzBtn.addEventListener('click', () => this.copyTikZ());
        this.downloadTexBtn.addEventListener('click', () => this.downloadTikZ());
        this.compileTikzBtn.addEventListener('click', () => this.compileTikZ());
        
        // TikZ options
        [this.optStandalone, this.optComments, this.optColors, this.optGrid].forEach(el => {
            el.addEventListener('change', () => this.updateTikZPreview());
        });
        
        // Export modal
        this.closeModal.addEventListener('click', () => this.closeExportModal());
        this.cancelExport.addEventListener('click', () => this.closeExportModal());
        this.confirmCopy.addEventListener('click', () => this.confirmExportCopy());
        this.confirmDownload.addEventListener('click', () => this.confirmExportDownload());
        
        // Modal backdrop click
        this.exportModal.addEventListener('click', (e) => {
            if (e.target === this.exportModal) this.closeExportModal();
        });
        
        // Context menu
        this.contextMenu.addEventListener('click', (e) => {
            const item = e.target.closest('.context-menu-item');
            if (item) this.handleContextAction(item.dataset.action);
        });
        
        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => this.handleKeydown(e));
        document.addEventListener('keyup', (e) => this.handleKeyup(e));
        
        // Window resize
        window.addEventListener('resize', () => this.app.resize());
        
        // Prevent context menu on canvas
        this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    
    // =========================================
    // Tool Management
    // =========================================
    setTool(tool) {
        // Exit polygon mode if active
        if (this.currentTool === 'polygon' && this.polygonPoints.length > 0) {
            this.cancelPolygon();
        }
        
        // Exit angle mode if active
        if (this.currentTool === 'angle' && this.angleClickStage > 0) {
            this.cancelAngle();
        }
        
        this.currentTool = tool;
        this.updateToolUI();
        this.updateCursor();
        this.setStatus(`Công cụ: ${this.getToolName(tool)}`);
    }
    
    getToolName(tool) {
        const names = {
            select: 'Chọn/Vôi (V)',
            point: 'Điểm (P)',
            line: 'Đường thẳng (L)',
            segment: 'Đoạn thẳng (S)',
            ray: 'Tia (R)',
            circle: 'Đường tròn (C)',
            arc: 'Cung tròn (A)',
            polygon: 'Đa giác (G)',
            angle: 'Góc (N)',
            text: 'Văn bản (T)'
        };
        return names[tool] || tool;
    }
    
    updateToolUI() {
        this.toolButtons.forEach(btn => {
            btn.classList.toggle('active', btn.dataset.tool === this.currentTool);
        });
    }
    
    updateCursor() {
        const cursors = {
            select: 'default',
            point: 'crosshair',
            line: 'crosshair',
            segment: 'crosshair',
            ray: 'crosshair',
            circle: 'crosshair',
            arc: 'crosshair',
            polygon: 'crosshair',
            angle: 'crosshair',
            text: 'text'
        };
        this.canvas.style.cursor = cursors[this.currentTool] || 'default';
    }
    
    // =========================================
    // Mouse/Touch Handling
    // =========================================
    handleMouseDown(e) {
        const rect = this.canvas.getBoundingClientRect();
        const x = (e.clientX - rect.left) / this.app.scale - this.app.offsetX;
        const y = (e.clientY - rect.top) / this.app.scale - this.app.offsetY;
        
        this.dragStart = { x, y };
        this.lastMouse = { x, y };
        
        // Right click - context menu
        if (e.button === 2) {
            this.showContextMenu(e.clientX, e.clientY, x, y);
            return;
        }
        
        // Left click
        if (e.button === 0) {
            const snapped = this.scene.snapPoint(x, y);
            this.handleToolAction(snapped.x, snapped.y, e);
        }
    }
    
    handleMouseMove(e) {
        const rect = this.canvas.getBoundingClientRect();
        const x = (e.clientX - rect.left) / this.app.scale - this.app.offsetX;
        const y = (e.clientY - rect.top) / this.app.scale - this.app.offsetY;
        
        this.lastMouse = { x, y };
        
        // Update coordinate display
        this.coordDisplay.textContent = `X: ${GeoDraw.Utils.fmt(x)}, Y: ${GeoDraw.Utils.fmt(y)}`;
        
        // Handle drag
        if (this.isDrawing && this.dragStart) {
            this.handleDrag(x, y);
        }
        
        // Update hover
        this.updateHover(x, y);
        
        // Update polygon preview
        if (this.currentTool === 'polygon' && this.polygonPoints.length > 0) {
            this.app.render();
        }
        
        // Update angle preview
        if (this.currentTool === 'angle' && this.angleClickStage > 0) {
            this.app.render();
        }
    }
    
    handleMouseUp(e) {
        if (e.button === 0 && this.isDrawing) {
            const rect = this.canvas.getBoundingClientRect();
            const x = (e.clientX - rect.left) / this.app.scale - this.app.offsetX;
            const y = (e.clientY - rect.top) / this.app.scale - this.app.offsetY;
            
            this.handleDragEnd(x, y);
        }
        this.isDrawing = false;
        this.selectionBox = null;
    }
    
    handleDrag(x, y) {
        const dx = x - this.lastMouse.x;
        const dy = y - this.lastMouse.y;
        
        switch (this.currentTool) {
            case 'select':
                if (this.selectionBox) {
                    // Update selection box
                    this.selectionBox = {
                        x: Math.min(this.dragStart.x, x),
                        y: Math.min(this.dragStart.y, y),
                        w: Math.abs(x - this.dragStart.x),
                        h: Math.abs(y - this.dragStart.y)
                    };
                } else if (this.app.draggedObject) {
                    // Drag selected object(s)
                    this.app.moveSelected(dx, dy);
                }
                break;
                
            case 'point':
            case 'segment':
            case 'line':
            case 'ray':
            case 'circle':
            case 'arc':
            case 'text':
                // Preview handled in render
                break;
        }
        
        this.lastMouse = { x, y };
        this.app.render();
    }
    
    handleDragEnd(x, y) {
        const snapped = this.scene.snapPoint(x, y);
        
        switch (this.currentTool) {
            case 'select':
                if (this.selectionBox && (this.selectionBox.w > 5 || this.selectionBox.h > 5)) {
                    this.selectObjectsInBox(this.selectionBox);
                }
                this.selectionBox = null;
                break;
                
            case 'point':
                this.createPoint(snapped.x, snapped.y);
                break;
                
            case 'segment':
                this.createSegment(snapped.x, snapped.y);
                break;
                
            case 'line':
                this.createLine(snapped.x, snapped.y);
                break;
                
            case 'ray':
                this.createRay(snapped.x, snapped.y);
                break;
                
            case 'circle':
                this.createCircle(snapped.x, snapped.y);
                break;
                
            case 'arc':
                this.createArc(snapped.x, snapped.y);
                break;
                
            case 'text':
                this.createText(snapped.x, snapped.y);
                break;
        }
        
        this.isDrawing = false;
        this.app.render();
        this.updateLayerList();
        this.updateTikZPreview();
    }
    
    // =========================================
    // Tool Actions
    // =========================================
    handleToolAction(x, y, e) {
        switch (this.currentTool) {
            case 'select':
                this.handleSelect(x, y, e);
                break;
                
            case 'polygon':
                this.handlePolygonClick(x, y);
                break;
                
            case 'angle':
                this.handleAngleClick(x, y);
                break;
                
            default:
                // Other tools start drawing on mousedown
                this.isDrawing = true;
                break;
        }
    }
    
    // Selection
    handleSelect(x, y, e) {
        const hitObj = this.hitTest(x, y);
        
        if (hitObj) {
            if (e.shiftKey || e.ctrlKey) {
                // Multi-select
                this.scene.select(hitObj.id, true);
            } else {
                // Single select
                this.scene.select(hitObj.id, false);
            }
            this.app.draggedObject = hitObj;
        } else {
            // Click empty space - start selection box or deselect
            if (!e.shiftKey && !e.ctrlKey) {
                this.scene.clearSelection();
            }
            this.selectionBox = { x, y, w: 0, h: 0 };
        }
        
        this.updatePropertyPanel();
        this.updateLayerList();
    }
    
    selectObjectsInBox(box) {
        const objects = this.scene.getAllObjects().filter(o => o.visible && !o.locked);
        
        objects.forEach(obj => {
            const bounds = obj.getBounds ? obj.getBounds(this.scene.pointsMap) : obj.getBounds();
            if (bounds && this.rectsIntersect(box, bounds)) {
                this.scene.select(obj.id, true);
            }
        });
        
        this.updatePropertyPanel();
        this.updateLayerList();
    }
    
    rectsIntersect(r1, r2) {
        return !(r1.x > r2.x + r2.w ||
                 r1.x + r1.w < r2.x ||
                 r1.y > r2.y + r2.h ||
                 r1.y + r1.h < r2.y);
    }
    
    // Point creation
    createPoint(x, y) {
        const label = this.scene.getNextLabel();
        const point = new GeoDraw.GeoPoint(x, y, { label });
        this.scene.addObject(point);
        this.setStatus(`Đã tạo điểm ${label}`);
    }
    
    // Segment creation (2 clicks)
    createSegment(x, y) {
        if (!this.tempPoint) {
            // First click - create temp point
            const label = this.scene.getNextLabel();
            this.tempPoint = new GeoDraw.GeoPoint(x, y, { label, color: '#2563eb' });
            this.scene.addObject(this.tempPoint);
            this.setStatus(`Điểm đầu: ${label}. Click điểm cuối.`);
        } else {
            // Second click - create segment
            const label = this.scene.getNextLabel();
            const endPoint = new GeoDraw.GeoPoint(x, y, { label });
            this.scene.addObject(endPoint);
            
            const segment = new GeoDraw.GeoSegment(this.tempPoint.id, endPoint.id);
            this.scene.addObject(segment);
            
            this.tempPoint = null;
            this.setStatus(`Đã tạo đoạn thẳng`);
        }
    }
    
    // Line creation (2 clicks)
    createLine(x, y) {
        if (!this.tempPoint) {
            const label = this.scene.getNextLabel();
            this.tempPoint = new GeoDraw.GeoPoint(x, y, { label, color: '#2563eb' });
            this.scene.addObject(this.tempPoint);
            this.setStatus(`Điểm trên đường: ${label}. Click điểm thứ 2.`);
        } else {
            const label = this.scene.getNextLabel();
            const p2 = new GeoDraw.GeoPoint(x, y, { label });
            this.scene.addObject(p2);
            
            const line = new GeoDraw.GeoLine(this.tempPoint.id, p2.id);
            this.scene.addObject(line);
            
            this.tempPoint = null;
            this.setStatus(`Đã tạo đường thẳng`);
        }
    }
    
    // Ray creation (2 clicks)
    createRay(x, y) {
        if (!this.tempPoint) {
            const label = this.scene.getNextLabel();
            this.tempPoint = new GeoDraw.GeoPoint(x, y, { label, color: '#2563eb' });
            this.scene.addObject(this.tempPoint);
            this.setStatus(`Điểm gốc: ${label}. Click điểm xác định hướng.`);
        } else {
            const label = this.scene.getNextLabel();
            const p2 = new GeoDraw.GeoPoint(x, y, { label });
            this.scene.addObject(p2);
            
            const ray = new GeoDraw.GeoRay(this.tempPoint.id, p2.id);
            this.scene.addObject(ray);
            
            this.tempPoint = null;
            this.setStatus(`Đã tạo tia`);
        }
    }
    
    // Circle creation (2 clicks: center, radius point)
    createCircle(x, y) {
        if (!this.tempPoint) {
            const label = this.scene.getNextLabel();
            this.tempPoint = new GeoDraw.GeoPoint(x, y, { label, color: '#2563eb' });
            this.scene.addObject(this.tempPoint);
            this.setStatus(`Tâm: ${label}. Click điểm trên đường tròn.`);
        } else {
            const label = this.scene.getNextLabel();
            const rPoint = new GeoDraw.GeoPoint(x, y, { label });
            this.scene.addObject(rPoint);
            
            const circle = new GeoDraw.GeoCircle(this.tempPoint.id, rPoint.id);
            this.scene.addObject(circle);
            
            this.tempPoint = null;
            this.setStatus(`Đã tạo đường tròn`);
        }
    }
    
    // Arc creation (3 clicks: center, start, end)
    createArc(x, y) {
        if (!this.arcCenter) {
            const label = this.scene.getNextLabel();
            this.arcCenter = new GeoDraw.GeoPoint(x, y, { label, color: '#2563eb' });
            this.scene.addObject(this.arcCenter);
            this.setStatus(`Tâm: ${label}. Click điểm bắt đầu.`);
        } else if (!this.arcStart) {
            const label = this.scene.getNextLabel();
            this.arcStart = new GeoDraw.GeoPoint(x, y, { label, color: '#10b981' });
            this.scene.addObject(this.arcStart);
            this.setStatus(`Điểm bắt đầu: ${label}. Click điểm kết thúc.`);
        } else {
            const label = this.scene.getNextLabel();
            const endPoint = new GeoDraw.GeoPoint(x, y, { label });
            this.scene.addObject(endPoint);
            
            const arc = new GeoDraw.GeoArc(this.arcCenter.id, this.arcStart.id, endPoint.id, { showAngle: true });
            this.scene.addObject(arc);
            
            this.arcCenter = null;
            this.arcStart = null;
            this.setStatus(`Đã tạo cung tròn`);
        }
    }
    
    // Polygon creation (multiple clicks, double-click or Enter to finish)
    handlePolygonClick(x, y) {
        const label = this.scene.getNextLabel();
        const point = new GeoDraw.GeoPoint(x, y, { label });
        this.scene.addObject(point);
        this.polygonPoints.push(point.id);
        
        if (this.polygonPoints.length >= 3) {
            this.setStatus(`Đã có ${this.polygonPoints.length} điểm. Double-click hoặc Enter để hoàn thành.`);
        }
    }
    
    cancelPolygon() {
        // Remove temp points
        this.polygonPoints.forEach(id => this.scene.removeObject(id));
        this.polygonPoints = [];
        this.setStatus('Đã hủy đa giác');
    }
    
    finishPolygon() {
        if (this.polygonPoints.length < 3) {
            this.cancelPolygon();
            return;
        }
        
        const polygon = new GeoDraw.GeoPolygon(this.polygonPoints, { closed: true });
        this.scene.addObject(polygon);
        this.polygonPoints = [];
        this.setStatus(`Đã tạo đa giác`);
    }
    
    // Angle creation (3 clicks: vertex, point1, point2)
    handleAngleClick(x, y) {
        const label = this.scene.getNextLabel();
        const point = new GeoDraw.GeoPoint(x, y, { label });
        this.scene.addObject(point);
        this.anglePoints.push(point.id);
        this.angleClickStage++;
        
        if (this.angleClickStage === 1) {
            this.setStatus(`Đỉnh góc: ${label}. Click điểm thứ nhất.`);
        } else if (this.angleClickStage === 2) {
            this.setStatus(`Điểm 1: ${label}. Click điểm thứ hai.`);
        } else if (this.angleClickStage === 3) {
            const angle = new GeoDraw.GeoAngle(this.anglePoints[0], this.anglePoints[1], this.anglePoints[2], { showMeasure: true });
            this.scene.addObject(angle);
            this.angleClickStage = 0;
            this.anglePoints = [];
            this.setStatus(`Đã tạo góc`);
        }
    }
    
    cancelAngle() {
        this.anglePoints.forEach(id => this.scene.removeObject(id));
        this.anglePoints = [];
        this.angleClickStage = 0;
        this.setStatus('Đã hủy góc');
    }
    
    // Text creation
    createText(x, y) {
        const text = prompt('Nhập văn bản:', 'Text');
        if (text !== null && text.trim() !== '') {
            const textObj = new GeoDraw.GeoText(x, y, text.trim(), { label: 'text' });
            this.scene.addObject(textObj);
            this.setStatus('Đã tạo văn bản');
        }
    }
    
    // =========================================
    // Hit Testing
    // =========================================
    hitTest(x, y) {
        const objects = this.scene.getAllObjects()
            .filter(o => o.visible && !o.locked)
            .sort((a, b) => (b.zIndex || 0) - (a.zIndex || 0));
        
        for (const obj of objects) {
            if (obj.type === 'point') {
                if (obj.hitTest(x, y)) return obj;
            } else if (typeof obj.hitTestWithPoints === 'function') {
                if (obj.hitTestWithPoints(x, y, this.scene.pointsMap)) return obj;
            } else if (obj.hitTest && obj.hitTest(x, y)) {
                return obj;
            }
        }
        return null;
    }
    
    updateHover(x, y) {
        const hitObj = this.hitTest(x, y);
        if (hitObj !== this.hoveredObject) {
            this.hoveredObject = hitObj;
            this.app.render();
        }
    }
    
    // =========================================
    // Context Menu
    // =========================================
    showContextMenu(clientX, clientY, canvasX, canvasY) {
        const hitObj = this.hitTest(canvasX, canvasY);
        
        if (hitObj) {
            this.scene.select(hitObj.id, false);
            this.updatePropertyPanel();
            this.updateLayerList();
        }
        
        this.contextMenu.style.left = `${clientX}px`;
        this.contextMenu.style.top = `${clientY}px`;
        this.contextMenu.classList.add('open');
        
        // Close on click outside
        const closeHandler = (e) => {
            if (!this.contextMenu.contains(e.target)) {
                this.contextMenu.classList.remove('open');
                document.removeEventListener('click', closeHandler);
            }
        };
        setTimeout(() => document.addEventListener('click', closeHandler), 0);
    }
    
    handleContextAction(action) {
        const selected = this.scene.getSelected();
        if (selected.length === 0) return;
        
        this.contextMenu.classList.remove('open');
        
        switch (action) {
            case 'delete':
                this.deleteSelected();
                break;
            case 'duplicate':
                this.duplicateSelected();
                break;
            case 'bringFront':
                this.bringToFront(selected[0]);
                break;
            case 'sendBack':
                this.sendToBack(selected[0]);
                break;
            case 'properties':
                this.showPropertiesModal(selected[0]);
                break;
        }
        
        this.app.render();
        this.updateLayerList();
        this.updateTikZPreview();
    }
    
    // =========================================
    // Object Operations
    // =========================================
    deleteSelected() {
        const selected = this.scene.getSelected();
        if (selected.length === 0) return;
        
        this.scene.history.beginBatch();
        selected.forEach(obj => {
            this.scene.history.recordRemove(obj);
            this.scene.removeObject(obj.id);
        });
        this.scene.history.endBatch();
        
        this.setStatus(`Đã xóa ${selected.length} đối tượng`);
    }
    
    duplicateSelected() {
        const selected = this.scene.getSelected();
        if (selected.length === 0) return;
        
        this.scene.history.beginBatch();
        selected.forEach(obj => {
            const clone = obj.clone();
            // Offset slightly
            if (typeof clone.move === 'function') {
                clone.move(10, 10);
            } else if (clone.x !== undefined) {
                clone.x += 10;
                clone.y += 10;
            }
            this.scene.addObject(clone);
        });
        this.scene.history.endBatch();
        
        this.setStatus(`Đã nhân bản ${selected.length} đối tượng`);
    }
    
    bringToFront(obj) {
        const maxZ = Math.max(...this.scene.getAllObjects().map(o => o.zIndex || 0), 0);
        obj.zIndex = maxZ + 1;
    }
    
    sendToBack(obj) {
        const minZ = Math.min(...this.scene.getAllObjects().map(o => o.zIndex || 0), 0);
        obj.zIndex = minZ - 1;
    }
    
    // =========================================
    // Property Panel
    // =========================================
    updatePropertyPanel() {
        const selected = this.scene.getSelected();
        
        if (selected.length === 0) {
            this.propertyPanel.innerHTML = '<p class="placeholder">Chọn một đối tượng để xem thuộc tính</p>';
            return;
        }
        
        if (selected.length > 1) {
            this.propertyPanel.innerHTML = `<p class="placeholder">${selected.length} đối tượng được chọn</p>`;
            return;
        }
        
        const obj = selected[0];
        let html = '';
        
        // Common properties
        html += this.createPropertyGroup('Chung', [
            this.createInput('label', 'Nhãn', obj.label, (v) => this.changeProperty(obj, 'label', v)),
            this.createCheckbox('showLabel', 'Hiện nhãn', obj.showLabel, (v) => this.changeProperty(obj, 'showLabel', v)),
            this.createCheckbox('visible', 'Hiện thị', obj.visible, (v) => this.changeProperty(obj, 'visible', v)),
            this.createCheckbox('locked', 'Khóa', obj.locked, (v) => this.changeProperty(obj, 'locked', v)),
        ]);
        
        // Style properties
        html += this.createPropertyGroup('Kiểu dáng', [
            this.createColorInput('color', 'Màu nét', obj.color, (v) => this.changeProperty(obj, 'color', v)),
            this.createNumberInput('strokeWidth', 'Độ dày nét', obj.strokeWidth, 0.5, 10, 0.5, (v) => this.changeProperty(obj, 'strokeWidth', v)),
            this.createColorInput('fillColor', 'Màu nền', obj.fillColor, (v) => this.changeProperty(obj, 'fillColor', v)),
            this.createNumberInput('fillOpacity', 'Độ mờ nền', obj.fillOpacity, 0, 1, 0.1, (v) => this.changeProperty(obj, 'fillOpacity', v)),
        ]);
        
        // Type-specific properties
        if (obj.type === 'point') {
            html += this.createPropertyGroup('Điểm', [
                this.createNumberInput('radius', 'Bán kính', obj.radius, 2, 20, 1, (v) => this.changeProperty(obj, 'radius', v)),
                this.createSelect('style', 'Kiểu', obj.style, ['filled', 'outlined', 'cross'], (v) => this.changeProperty(obj, 'style', v)),
            ]);
        } else if (obj.type === 'segment') {
            html += this.createPropertyGroup('Đoạn thẳng', [
                this.createCheckbox('showLength', 'Hiện độ dài', obj.showLength, (v) => this.changeProperty(obj, 'showLength', v)),
            ]);
        } else if (obj.type === 'circle') {
            // Circle specific
        } else if (obj.type === 'polygon') {
            html += this.createPropertyGroup('Đa giác', [
                this.createCheckbox('showArea', 'Hiện diện tích', obj.showArea, (v) => this.changeProperty(obj, 'showArea', v)),
                this.createCheckbox('showPerimeter', 'Hiện chu vi', obj.showPerimeter, (v) => this.changeProperty(obj, 'showPerimeter', v)),
            ]);
        } else if (obj.type === 'angle') {
            html += this.createPropertyGroup('Góc', [
                this.createNumberInput('radius', 'Bán kính hiển thị', obj.radius, 10, 100, 5, (v) => this.changeProperty(obj, 'radius', v)),
                this.createCheckbox('showMeasure', 'Hiện độ đo', obj.showMeasure, (v) => this.changeProperty(obj, 'showMeasure', v)),
                this.createSelect('angleType', 'Loại góc', obj.angleType, ['interior', 'exterior', 'reflex'], (v) => this.changeProperty(obj, 'angleType', v)),
            ]);
        } else if (obj.type === 'text') {
            html += this.createPropertyGroup('Văn bản', [
                this.createInput('text', 'Nội dung', obj.text, (v) => this.changeProperty(obj, 'text', v)),
                this.createNumberInput('fontSize', 'Cỡ chữ', obj.fontSize, 8, 72, 1, (v) => this.changeProperty(obj, 'fontSize', v)),
                this.createSelect('align', 'Căn lề', obj.align, ['left', 'center', 'right'], (v) => this.changeProperty(obj, 'align', v)),
                this.createNumberInput('rotation', 'Xoay (độ)', obj.rotation, -360, 360, 15, (v) => this.changeProperty(obj, 'rotation', v)),
            ]);
        }
        
        // Layer
        html += this.createPropertyGroup('Lớp', [
            this.createLayerSelect(obj.layer, (v) => this.changeLayer(obj, v)),
        ]);
        
        this.propertyPanel.innerHTML = html;
    }
    
    createPropertyGroup(title, controls) {
        return `<div class="property-group">
            <label>${title}</label>
            ${controls.join('')}
        </div>`;
    }
    
    createInput(id, label, value, onChange) {
        return `<div class="property-row">
            <label style="min-width: 80px;">${label}</label>
            <input type="text" class="property-input" data-prop="${id}" value="${value}" placeholder="${label}">
        </div>`;
    }
    
    createNumberInput(id, label, value, min, max, step, onChange) {
        return `<div class="property-row">
            <label style="min-width: 80px;">${label}</label>
            <input type="number" class="property-input" data-prop="${id}" value="${value}" min="${min}" max="${max}" step="${step}">
        </div>`;
    }
    
    createCheckbox(id, label, value, onChange) {
        return `<div class="property-row">
            <label class="checkbox-label">
                <input type="checkbox" data-prop="${id}" ${value ? 'checked' : ''}>
                ${label}
            </label>
        </div>`;
    }
    
    createColorInput(id, label, value, onChange) {
        return `<div class="property-row">
            <label style="min-width: 80px;">${label}</label>
            <input type="color" class="color-picker" data-prop="${id}" value="${value}">
        </div>`;
    }
    
    createSelect(id, label, value, options, onChange) {
        const opts = options.map(o => `<option value="${o}" ${o === value ? 'selected' : ''}>${o}</option>`).join('');
        return `<div class="property-row">
            <label style="min-width: 80px;">${label}</label>
            <select class="property-select" data-prop="${id}">${opts}</select>
        </div>`;
    }
    
    createLayerSelect(currentLayer, onChange) {
        const layers = Array.from(this.scene.layers.values());
        const opts = layers.map(l => `<option value="${l.id}" ${l.id === currentLayer ? 'selected' : ''}>${l.name}</option>`).join('');
        return `<div class="property-row">
            <label style="min-width: 80px;">Lớp</label>
            <select class="property-select" data-prop="layer">${opts}</select>
        </div>`;
    }
    
    changeProperty(obj, prop, value) {
        const oldValue = obj[prop];
        if (oldValue === value) return;
        
        // Type conversion
        if (typeof oldValue === 'number') value = Number(value);
        else if (typeof oldValue === 'boolean') value = Boolean(value);
        
        this.scene.history.recordPropertyChange(obj.id, prop, oldValue, value);
        obj[prop] = value;
        obj.updatedAt = Date.now();
        
        this.app.render();
        this.updateTikZPreview();
    }
    
    changeLayer(obj, newLayerId) {
        if (obj.layer === newLayerId) return;
        
        const oldLayer = this.scene.layers.get(obj.layer);
        const newLayer = this.scene.layers.get(newLayerId);
        
        if (oldLayer) oldLayer.removeObject(obj.id);
        if (newLayer) newLayer.addObject(obj.id);
        
        this.scene.history.recordPropertyChange(obj.id, 'layer', obj.layer, newLayerId);
        obj.layer = newLayerId;
        
        this.updateLayerList();
        this.app.render();
    }
    
    // =========================================
    // Layer List
    // =========================================
    updateLayerList() {
        const layers = Array.from(this.scene.layers.values());
        let html = '';
        
        layers.forEach(layer => {
            const objCount = layer.objects.filter(id => this.scene.objects.has(id)).length;
            const isDefault = layer.id === 'default';
            
            html += `<li class="layer-item ${this.app.currentLayer === layer.id ? 'active' : ''}" data-layer="${layer.id}">
                <input type="checkbox" ${layer.visible ? 'checked' : ''} data-action="visibility" ${isDefault ? 'disabled' : ''}>
                <span class="layer-icon" style="background: ${layer.color}20; color: ${layer.color};">
                    <i class="fas fa-${isDefault ? 'layer-group' : 'square'}"></i>
                </span>
                <span class="layer-name" title="${layer.name}">${layer.name}</span>
                <span style="font-size: 0.7rem; color: var(--text-muted);">${objCount}</span>
                <div class="layer-actions">
                    <button class="layer-action-btn" data-action="edit" title="Đổi tên"><i class="fas fa-edit"></i></button>
                    <button class="layer-action-btn" data-action="delete" title="Xóa" ${isDefault ? 'disabled' : ''}><i class="fas fa-trash"></i></button>
                </div>
            </li>`;
        });
        
        this.layerList.innerHTML = html;
        
        // Bind layer events
        this.layerList.querySelectorAll('.layer-item').forEach(item => {
            item.addEventListener('click', (e) => {
                if (e.target.closest('.layer-action-btn')) return;
                if (e.target.type === 'checkbox') return;
                this.app.currentLayer = item.dataset.layer;
                this.updateLayerList();
            });
            
            item.querySelector('input[type="checkbox"]').addEventListener('change', (e) => {
                const layer = this.scene.layers.get(item.dataset.layer);
                if (layer) {
                    layer.visible = e.target.checked;
                    this.app.render();
                }
            });
            
            item.querySelector('[data-action="edit"]').addEventListener('click', (e) => {
                e.stopPropagation();
                this.renameLayer(item.dataset.layer);
            });
            
            item.querySelector('[data-action="delete"]').addEventListener('click', (e) => {
                e.stopPropagation();
                this.deleteLayer(item.dataset.layer);
            });
        });
    }
    
    addLayer() {
        const name = prompt('Tên lớp mới:', `Lớp ${this.scene.layers.size + 1}`);
        if (name) {
            const layer = this.scene.addLayer(name);
            this.app.currentLayer = layer.id;
            this.updateLayerList();
        }
    }
    
    renameLayer(layerId) {
        const layer = this.scene.layers.get(layerId);
        if (!layer || layerId === 'default') return;
        
        const name = prompt('Tên mới:', layer.name);
        if (name) {
            layer.name = name;
            this.updateLayerList();
        }
    }
    
    deleteLayer(layerId) {
        if (layerId === 'default') return;
        if (confirm('Xóa lớp này? Các đối tượng sẽ được chuyển về lớp mặc định.')) {
            this.scene.removeLayer(layerId);
            if (this.app.currentLayer === layerId) {
                this.app.currentLayer = 'default';
            }
            this.updateLayerList();
        }
    }
    
    // =========================================
    // TikZ Preview
    // =========================================
    updateTikZPreview() {
        const options = {
            standalone: this.optStandalone.checked,
            comments: this.optComments.checked,
            colors: this.optColors.checked,
            grid: this.optGrid.checked
        };
        
        const code = GeoDraw.TikZGenerator.generate(this.scene, options);
        this.tikzCode.innerHTML = `<code>${this.highlightTikZ(code)}</code>`;
    }
    
    highlightTikZ(code) {
        return code
            .replace(/(\\[a-zA-Z]+)/g, '<span class="keyword">$1</span>')
            .replace(/(\{[^}]*\})/g, '<span class="string">$1</span>')
            .replace(/(%.*$)/gm, '<span class="comment">$1</span>')
            .replace(/(\d+\.?\d*)/g, '<span class="number">$1</span>');
    }
    
    // =========================================
    // Export Functions
    // =========================================
    openExportModal() {
        // Sync options from TikZ panel
        this.expStandalone.checked = this.optStandalone.checked;
        this.expPreamble.checked = this.optStandalone.checked;
        this.expComments.checked = this.optComments.checked;
        this.expColors.checked = this.optColors.checked;
        this.expGrid.checked = this.optGrid.checked;
        
        this.updateExportPreview();
        this.exportModal.classList.add('open');
    }
    
    closeExportModal() {
        this.exportModal.classList.remove('open');
    }
    
    updateExportPreview() {
        const options = {
            standalone: this.expStandalone.checked,
            preamble: this.expPreamble.checked,
            comments: this.expComments.checked,
            colors: this.expColors.checked,
            grid: this.expGrid.checked
        };
        
        const code = GeoDraw.TikZGenerator.generate(this.scene, options);
        this.exportPreview.textContent = code;
    }
    
    confirmExportCopy() {
        const code = this.exportPreview.textContent;
        navigator.clipboard.writeText(code).then(() => {
            this.setStatus('Đã copy mã TikZ vào clipboard');
            this.closeExportModal();
        });
    }
    
    confirmExportDownload() {
        const code = this.exportPreview.textContent;
        const blob = new Blob([code], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `geodraw_${Date.now()}.tex`;
        a.click();
        URL.revokeObjectURL(url);
        this.setStatus('Đã tải file .tex');
        this.closeExportModal();
    }
    
    copyTikZ() {
        const code = this.tikzCode.textContent;
        navigator.clipboard.writeText(code).then(() => {
            this.setStatus('Đã copy mã TikZ');
        });
    }
    
    downloadTikZ() {
        const code = this.tikzCode.textContent;
        const blob = new Blob([code], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `geodraw_${Date.now()}.tex`;
        a.click();
        URL.revokeObjectURL(url);
        this.setStatus('Đã tải file .tex');
    }
    
    compileTikZ() {
        // Open in Overleaf or show compile instructions
        const code = this.tikzCode.textContent;
        const encoded = encodeURIComponent(code);
        window.open(`https://overleaf.com/docs/new?snippet=${encoded}`, '_blank');
    }
    
    exportPNG() {
        const dataUrl = this.app.mainCanvas.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = `geodraw_${Date.now()}.png`;
        a.click();
        this.setStatus('Đã xuất PNG');
    }
    
    exportSVG() {
        // For SVG, we'd need to use p5.js-svg or recreate
        alert('Xuất SVG cần thư viện p5.js-svg. Hiện tại hãy dùng TikZ → compile LaTeX → PDF → SVG');
    }
    
    // =========================================
    // Panel Toggles
    // =========================================
    toggleLeftPanel() {
        this.leftSidebar.classList.toggle('collapsed');
        this.leftPanelToggle.querySelector('i').classList.toggle('fa-chevron-left');
        this.leftPanelToggle.querySelector('i').classList.toggle('fa-chevron-right');
    }
    
    toggleRightPanel() {
        this.rightSidebar.classList.toggle('collapsed');
        this.rightPanelToggle.querySelector('i').classList.toggle('fa-chevron-right');
        this.rightPanelToggle.querySelector('i').classList.toggle('fa-chevron-left');
    }
    
    // =========================================
    // Grid & Snap
    // =========================================
    toggleGrid() {
        this.app.showGrid = !this.app.showGrid;
        this.gridToggle.classList.toggle('active', this.app.showGrid);
        this.app.render();
    }
    
    toggleSnap() {
        this.scene.snapEnabled = !this.scene.snapEnabled;
        this.snapToggle.classList.toggle('active', this.scene.snapEnabled);
        this.setStatus(`Snap: ${this.scene.snapEnabled ? 'Bật' : 'Tắt'}`);
    }
    
    // =========================================
    // Keyboard Shortcuts
    // =========================================
    handleKeydown(e) {
        // Ignore if typing in input
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
        
        // Tool shortcuts
        const toolKeys = {
            'KeyV': 'select',
            'KeyP': 'point',
            'KeyL': 'line',
            'KeyS': 'segment',
            'KeyR': 'ray',
            'KeyC': 'circle',
            'KeyA': 'arc',
            'KeyG': 'polygon',
            'KeyN': 'angle',
            'KeyT': 'text'
        };
        
        if (toolKeys[e.code]) {
            e.preventDefault();
            this.setTool(toolKeys[e.code]);
            return;
        }
        
        // Undo/Redo
        if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
            e.preventDefault();
            if (e.shiftKey) this.app.redo();
            else this.app.undo();
        }
        if ((e.ctrlKey || e.metaKey) && e.key === 'y') {
            e.preventDefault();
            this.app.redo();
        }
        
        // Grid/Snap
        if (e.key === 'g' && !e.ctrlKey && !e.metaKey) {
            e.preventDefault();
            this.toggleGrid();
        }
        if (e.key === 'g' && e.shiftKey) {
            e.preventDefault();
            this.toggleSnap();
        }
        
        // Delete
        if (e.key === 'Delete' || e.key === 'Backspace') {
            e.preventDefault();
            this.deleteSelected();
        }
        
        // Escape - cancel current action
        if (e.key === 'Escape') {
            if (this.currentTool === 'polygon') this.cancelPolygon();
            else if (this.currentTool === 'angle') this.cancelAngle();
            else if (this.tempPoint) {
                this.scene.removeObject(this.tempPoint.id);
                this.tempPoint = null;
            } else if (this.arcCenter) {
                this.scene.removeObject(this.arcCenter.id);
                this.scene.removeObject(this.arcStart.id);
                this.arcCenter = null;
                this.arcStart = null;
            }
            this.scene.clearSelection();
            this.app.render();
        }
        
        // Enter - finish polygon
        if (e.key === 'Enter' && this.currentTool === 'polygon') {
            this.finishPolygon();
        }
        
        // Export
        if ((e.ctrlKey || e.metaKey) && e.key === 'e') {
            e.preventDefault();
            this.openExportModal();
        }
        
        // Zoom
        if (e.key === '=' || e.key === '+') {
            if (e.ctrlKey || e.metaKey) {
                e.preventDefault();
                this.app.zoom(1.2);
            }
        }
        if (e.key === '-') {
            if (e.ctrlKey || e.metaKey) {
                e.preventDefault();
                this.app.zoom(0.8);
            }
        }
        if (e.key === '0' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            this.app.zoomReset();
        }
    }
    
    handleKeyup(e) {
        // Key release handling if needed
    }
    
    // =========================================
    // Status Bar
    // =========================================
    setStatus(message) {
        this.statusMessage.textContent = message;
        // Clear after 3 seconds
        clearTimeout(this.statusTimeout);
        this.statusTimeout = setTimeout(() => {
            this.statusMessage.textContent = 'Sẵn sàng';
        }, 3000);
    }
    
    updateStatusBar() {
        const objects = this.scene.getAllObjects().filter(o => o.visible);
        this.objectCount.textContent = `${objects.length} đối tượng`;
        this.selectedCount.textContent = `${this.scene.selection.size} được chọn`;
        this.gridSizeEl.textContent = `Lưới: ${this.scene.gridSize}px`;
        this.canvasSizeEl.textContent = `Canvas: ${this.app.width}×${this.app.height}`;
    }
    
    // =========================================
    // Properties Modal
    // =========================================
    showPropertiesModal(obj) {
        // Could implement a detailed modal here
        console.log('Properties for:', obj);
    }
    
    // =========================================
    // Render Overlay (selection, hover, temp objects)
    // =========================================
    renderOverlay() {
        const ctx = this.overlayCtx;
        const scale = this.app.scale;
        
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        ctx.save();
        ctx.scale(scale, scale);
        ctx.translate(this.app.offsetX, this.app.offsetY);
        
        // Draw selection box
        if (this.selectionBox) {
            ctx.strokeStyle = '#2563eb';
            ctx.lineWidth = 1 / scale;
            ctx.setLineDash([5 / scale, 5 / scale]);
            ctx.strokeRect(this.selectionBox.x, this.selectionBox.y, this.selectionBox.w, this.selectionBox.h);
            ctx.fillStyle = 'rgba(37, 99, 235, 0.1)';
            ctx.fillRect(this.selectionBox.x, this.selectionBox.y, this.selectionBox.w, this.selectionBox.h);
            ctx.setLineDash([]);
        }
        
        // Draw selection handles for selected objects
        this.scene.getSelected().forEach(obj => {
            this.drawSelectionHandles(ctx, obj, scale);
        });
        
        // Draw hover highlight
        if (this.hoveredObject && !this.scene.selection.has(this.hoveredObject.id)) {
            this.drawHoverHighlight(ctx, this.hoveredObject, scale);
        }
        
        // Draw temp objects preview
        if (this.tempPoint && this.currentTool !== 'select') {
            this.drawTempPoint(ctx, this.tempPoint, scale);
        }
        
        if (this.arcCenter && this.arcStart) {
            this.drawArcPreview(ctx, scale);
        }
        
        // Draw polygon preview
        if (this.currentTool === 'polygon' && this.polygonPoints.length > 0) {
            this.drawPolygonPreview(ctx, scale);
        }
        
        // Draw angle preview
        if (this.currentTool === 'angle' && this.angleClickStage > 0) {
            this.drawAnglePreview(ctx, scale);
        }
        
        ctx.restore();
    }
    
    drawSelectionHandles(ctx, obj, scale) {
        const bounds = obj.getBounds ? obj.getBounds(this.scene.pointsMap) : obj.getBounds();
        if (!bounds || bounds.w === 0) return;
        
        const handleSize = 8 / scale;
        const handles = [
            { x: bounds.x, y: bounds.y }, // TL
            { x: bounds.x + bounds.w, y: bounds.y }, // TR
            { x: bounds.x, y: bounds.y + bounds.h }, // BL
            { x: bounds.x + bounds.w, y: bounds.y + bounds.h }, // BR
            { x: bounds.x + bounds.w/2, y: bounds.y }, // T
            { x: bounds.x + bounds.w/2, y: bounds.y + bounds.h }, // B
            { x: bounds.x, y: bounds.y + bounds.h/2 }, // L
            { x: bounds.x + bounds.w, y: bounds.y + bounds.h/2 }, // R
        ];
        
        ctx.fillStyle = '#2563eb';
        ctx.strokeStyle = 'white';
        ctx.lineWidth = 1 / scale;
        
        handles.forEach(h => {
            ctx.beginPath();
            ctx.rect(h.x - handleSize/2, h.y - handleSize/2, handleSize, handleSize);
            ctx.fill();
            ctx.stroke();
        });
    }
    
    drawHoverHighlight(ctx, obj, scale) {
        const bounds = obj.getBounds ? obj.getBounds(this.scene.pointsMap) : obj.getBounds();
        if (!bounds || bounds.w === 0) return;
        
        ctx.strokeStyle = 'rgba(37, 99, 235, 0.5)';
        ctx.lineWidth = 2 / scale;
        ctx.setLineDash([4 / scale, 4 / scale]);
        ctx.strokeRect(bounds.x - 2/scale, bounds.y - 2/scale, bounds.w + 4/scale, bounds.h + 4/scale);
        ctx.setLineDash([]);
    }
    
    drawTempPoint(ctx, point, scale) {
        ctx.fillStyle = point.color || '#2563eb';
        ctx.beginPath();
        ctx.arc(point.x, point.y, (point.radius || 4) / scale, 0, Math.PI * 2);
        ctx.fill();
        
        // Label
        if (point.label) {
            ctx.font = `${12/scale}px sans-serif`;
            ctx.fillStyle = point.color || '#2563eb';
            ctx.textAlign = 'left';
            ctx.fillText(point.label, point.x + 8/scale, point.y - 8/scale);
        }
    }
    
    drawArcPreview(ctx, scale) {
        if (!this.arcCenter || !this.arcStart) return;
        
        const radius = GeoDraw.Utils.dist(
            this.arcCenter.x, this.arcCenter.y,
            this.arcStart.x, this.arcStart.y
        );
        
        const startAngle = Math.atan2(this.arcStart.y - this.arcCenter.y, this.arcStart.x - this.arcCenter.x);
        const endAngle = Math.atan2(this.lastMouse.y - this.arcCenter.y, this.lastMouse.x - this.arcCenter.x);
        
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 2 / scale;
        ctx.beginPath();
        ctx.arc(this.arcCenter.x, this.arcCenter.y, radius, startAngle, endAngle);
        ctx.stroke();
        
        // Draw radius line
        ctx.setLineDash([4/scale, 4/scale]);
        ctx.beginPath();
        ctx.moveTo(this.arcCenter.x, this.arcCenter.y);
        ctx.lineTo(this.lastMouse.x, this.lastMouse.y);
        ctx.stroke();
        ctx.setLineDash([]);
    }
    
    drawPolygonPreview(ctx, scale) {
        if (this.polygonPoints.length < 2) return;
        
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2 / scale;
        ctx.setLineDash([4/scale, 4/scale]);
        ctx.beginPath();
        
        this.polygonPoints.forEach((id, i) => {
            const p = this.scene.pointsMap.get(id);
            if (!p) return;
            if (i === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
        });
        
        // Line to mouse
        const lastPoint = this.scene.pointsMap.get(this.polygonPoints[this.polygonPoints.length - 1]);
        if (lastPoint) {
            ctx.lineTo(this.lastMouse.x, this.lastMouse.y);
        }
        
        ctx.stroke();
        ctx.setLineDash([]);
        
        // Draw points
        this.polygonPoints.forEach((id, i) => {
            const p = this.scene.pointsMap.get(id);
            if (!p) return;
            ctx.fillStyle = i === 0 ? '#f59e0b' : '#10b981';
            ctx.beginPath();
            ctx.arc(p.x, p.y, 4/scale, 0, Math.PI * 2);
            ctx.fill();
        });
    }
    
    drawAnglePreview(ctx, scale) {
        if (this.angleClickStage < 1) return;
        
        const vertex = this.scene.pointsMap.get(this.anglePoints[0]);
        if (!vertex) return;
        
        ctx.strokeStyle = '#8b5cf6';
        ctx.lineWidth = 2 / scale;
        ctx.setLineDash([4/scale, 4/scale]);
        
        // First ray
        if (this.angleClickStage >= 1) {
            const p1 = this.scene.pointsMap.get(this.anglePoints[1]);
            if (p1) {
                ctx.beginPath();
                ctx.moveTo(vertex.x, vertex.y);
                ctx.lineTo(p1.x, p1.y);
                ctx.stroke();
            }
        }
        
        // Second ray (to mouse)
        if (this.angleClickStage >= 2) {
            ctx.beginPath();
            ctx.moveTo(vertex.x, vertex.y);
            ctx.lineTo(this.lastMouse.x, this.lastMouse.y);
            ctx.stroke();
        }
        
        ctx.setLineDash([]);
        
        // Draw angle arc
        if (this.angleClickStage >= 2) {
            const p1 = this.scene.pointsMap.get(this.anglePoints[1]);
            if (p1) {
                const r = 30;
                const a1 = Math.atan2(p1.y - vertex.y, p1.x - vertex.x);
                const a2 = Math.atan2(this.lastMouse.y - vertex.y, this.lastMouse.x - vertex.x);
                
                ctx.beginPath();
                ctx.arc(vertex.x, vertex.y, r, a1, a2);
                ctx.stroke();
            }
        }
    }
}

// Export
window.GeoDraw = window.GeoDraw || {};
window.GeoDraw.UIController = UIController;