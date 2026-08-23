/**
 * GeoDraw - Main Application
 * Entry point, p5.js integration, render loop
 */

// Global app instance
let app = null;

// p5.js sketch
const sketch = (p) => {
    // =========================================
    // p5.js Setup
    // =========================================
    p.setup = () => {
        // Disable friendly errors for performance
        p.pixelDensity(1);
        p.disableFriendlyErrors = true;
        
        // Create canvas
        const wrapper = document.getElementById('canvasWrapper');
        const width = wrapper.clientWidth;
        const height = wrapper.clientHeight;
        
        app.mainCanvas = p.createCanvas(width, height);
        app.mainCanvas.parent('canvasWrapper');
        app.mainCanvas.id('p5canvas');
        app.canvas = app.mainCanvas; // Set alias for UI controller
        
        // Create overlay canvas for selection/UI
        app.overlayCanvas = document.getElementById('overlayCanvas');
        app.overlayCanvas.width = width;
        app.overlayCanvas.height = height;
        app.overlayCtx = app.overlayCanvas.getContext('2d');
        
        // Initialize app
        app.init(width, height);
        
        // Set color mode
        p.colorMode(p.RGB, 255, 255, 255, 255);
        p.angleMode(p.RADIANS);
        
        // Initial render
        app.render();
    };
    
    // =========================================
    // p5.js Draw Loop
    // =========================================
    p.draw = () => {
        if (!app.needsRender) return;
        app.needsRender = false;
        
        // Clear background
        p.background(255);
        
        // Draw grid
        if (app.showGrid) {
            drawGrid(p, app);
        }
        
        // Draw axes
        drawAxes(p, app);
        
        // Draw all objects
        drawObjects(p, app);
        
        // Update overlay
        app.ui.renderOverlay();
        
        // Update status bar
        app.ui.updateStatusBar();
    };
    
    // =========================================
    // p5.js Mouse Events
    // =========================================
    p.mousePressed = () => {
        // Only handle if mouse is over canvas
        if (p.mouseX < 0 || p.mouseX > p.width || p.mouseY < 0 || p.mouseY > p.height) return;
        
        // Convert to canvas coordinates
        const x = (p.mouseX / app.scale) - app.offsetX;
        const y = (p.mouseY / app.scale) - app.offsetY;
        
        // Create a synthetic event
        const e = {
            clientX: p.mouseX + app.canvasWrapperRect.left,
            clientY: p.mouseY + app.canvasWrapperRect.top,
            button: p.mouseButton === p.LEFT ? 0 : p.mouseButton === p.RIGHT ? 2 : 1,
            shiftKey: p.keyIsDown(p.SHIFT),
            ctrlKey: p.keyIsDown(p.CONTROL),
            metaKey: p.keyIsDown(p.META),
            altKey: p.keyIsDown(p.ALT)
        };
        
        app.ui.handleMouseDown(e);
        app.needsRender = true;
    };
    
    p.mouseDragged = () => {
        if (p.mouseX < 0 || p.mouseX > p.width || p.mouseY < 0 || p.mouseY > p.height) return;
        
        const e = {
            clientX: p.mouseX + app.canvasWrapperRect.left,
            clientY: p.mouseY + app.canvasWrapperRect.top,
            button: 0,
            shiftKey: p.keyIsDown(p.SHIFT),
            ctrlKey: p.keyIsDown(p.CONTROL),
            metaKey: p.keyIsDown(p.META),
            altKey: p.keyIsDown(p.ALT)
        };
        
        app.ui.handleMouseMove(e);
        app.needsRender = true;
    };
    
    p.mouseReleased = () => {
        const e = {
            clientX: p.mouseX + app.canvasWrapperRect.left,
            clientY: p.mouseY + app.canvasWrapperRect.top,
            button: 0,
            shiftKey: p.keyIsDown(p.SHIFT),
            ctrlKey: p.keyIsDown(p.CONTROL),
            metaKey: p.keyIsDown(p.META),
            altKey: p.keyIsDown(p.ALT)
        };
        
        app.ui.handleMouseUp(e);
        app.needsRender = true;
    };
    
    p.mouseMoved = () => {
        if (p.mouseX < 0 || p.mouseX > p.width || p.mouseY < 0 || p.mouseY > p.height) return;
        
        const e = {
            clientX: p.mouseX + app.canvasWrapperRect.left,
            clientY: p.mouseY + app.canvasWrapperRect.top,
            button: -1,
            shiftKey: p.keyIsDown(p.SHIFT),
            ctrlKey: p.keyIsDown(p.CONTROL),
            metaKey: p.keyIsDown(p.META),
            altKey: p.keyIsDown(p.ALT)
        };
        
        app.ui.handleMouseMove(e);
        app.needsRender = true;
    };
    
    p.mouseWheel = (e) => {
        // Zoom with mouse wheel
        if (p.keyIsDown(p.CONTROL) || p.keyIsDown(p.META)) {
            e.preventDefault();
            const factor = e.delta > 0 ? 0.9 : 1.1;
            app.zoom(factor, p.mouseX, p.mouseY);
            app.needsRender = true;
        }
    };
    
    // =========================================
    // p5.js Resize
    // =========================================
    p.windowResized = () => {
        app.resize();
    };
    
    // =========================================
    // Drawing Functions
    // =========================================
    function drawGrid(p, app) {
        const gridSize = app.scene.gridSize;
        const bounds = app.getVisibleBounds();
        
        p.stroke(220, 220, 220);
        p.strokeWeight(1 / app.scale);
        
        // Vertical lines
        const startX = Math.floor(bounds.minX / gridSize) * gridSize;
        for (let x = startX; x <= bounds.maxX; x += gridSize) {
            p.line(x, bounds.minY, x, bounds.maxY);
        }
        
        // Horizontal lines
        const startY = Math.floor(bounds.minY / gridSize) * gridSize;
        for (let y = startY; y <= bounds.maxY; y += gridSize) {
            p.line(bounds.minX, y, bounds.maxX, y);
        }
        
        // Major grid lines (every 5)
        p.stroke(200, 200, 200);
        const majorSize = gridSize * 5;
        const majorStartX = Math.floor(bounds.minX / majorSize) * majorSize;
        for (let x = majorStartX; x <= bounds.maxX; x += majorSize) {
            p.line(x, bounds.minY, x, bounds.maxY);
        }
        const majorStartY = Math.floor(bounds.minY / majorSize) * majorSize;
        for (let y = majorStartY; y <= bounds.maxY; y += majorSize) {
            p.line(bounds.minX, y, bounds.maxX, y);
        }
    }
    
    function drawAxes(p, app) {
        const bounds = app.getVisibleBounds();
        
        // Check if origin is visible
        if (bounds.minX <= 0 && bounds.maxX >= 0 && bounds.minY <= 0 && bounds.maxY >= 0) {
            p.stroke(150, 150, 150);
            p.strokeWeight(1.5 / app.scale);
            
            // X axis
            p.line(bounds.minX, 0, bounds.maxX, 0);
            // Y axis
            p.line(0, bounds.minY, 0, bounds.maxY);
            
            // Arrow heads
            const arrowSize = 10 / app.scale;
            p.fill(150, 150, 150);
            p.noStroke();
            
            // X arrow
            p.push();
            p.translate(bounds.maxX, 0);
            p.triangle(0, 0, -arrowSize, -arrowSize/2, -arrowSize, arrowSize/2);
            p.pop();
            
            // Y arrow
            p.push();
            p.translate(0, bounds.minY);
            p.rotate(-p.HALF_PI);
            p.triangle(0, 0, -arrowSize, -arrowSize/2, -arrowSize, arrowSize/2);
            p.pop();
            
            // Labels
            p.fill(100, 100, 100);
            p.noStroke();
            p.textSize(12 / app.scale);
            p.textAlign(p.LEFT, p.BOTTOM);
            p.text('x', bounds.maxX - 15/app.scale, -5/app.scale);
            p.textAlign(p.RIGHT, p.TOP);
            p.text('y', 5/app.scale, bounds.minY + 15/app.scale);
        }
    }
    
    function drawObjects(p, app) {
        const objects = app.scene.getAllObjects()
            .filter(o => o.visible)
            .sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0));
        
        objects.forEach(obj => {
            drawObject(p, app, obj);
        });
    }
    
    function drawObject(p, app, obj) {
        const isSelected = app.scene.selection.has(obj.id);
        const isHovered = app.ui.hoveredObject === obj;
        
        // Set styles
        const color = p.color(obj.color);
        const fillColor = obj.fillColor !== 'transparent' ? p.color(obj.fillColor) : null;
        
        p.stroke(color);
        p.strokeWeight(obj.strokeWidth / app.scale);
        
        if (obj.dashPattern && obj.dashPattern.length > 0) {
            p.drawingContext.setLineDash(obj.dashPattern.map(d => d / app.scale));
        } else {
            p.drawingContext.setLineDash([]);
        }
        
        if (fillColor) {
            p.fill(fillColor);
            // Set opacity
            p.drawingContext.globalAlpha = obj.fillOpacity;
        } else {
            p.noFill();
        }
        
        // Selection highlight
        if (isSelected) {
            p.drawingContext.shadowColor = 'rgba(37, 99, 235, 0.5)';
            p.drawingContext.shadowBlur = 4 / app.scale;
        } else if (isHovered) {
            p.drawingContext.shadowColor = 'rgba(37, 99, 235, 0.3)';
            p.drawingContext.shadowBlur = 2 / app.scale;
        } else {
            p.drawingContext.shadowBlur = 0;
        }
        
        // Draw based on type
        switch (obj.type) {
            case 'point':
                drawPoint(p, app, obj);
                break;
            case 'segment':
                drawSegment(p, app, obj);
                break;
            case 'line':
                drawLine(p, app, obj);
                break;
            case 'ray':
                drawRay(p, app, obj);
                break;
            case 'circle':
                drawCircle(p, app, obj);
                break;
            case 'arc':
                drawArc(p, app, obj);
                break;
            case 'polygon':
                drawPolygon(p, app, obj);
                break;
            case 'angle':
                drawAngle(p, app, obj);
                break;
            case 'text':
                drawText(p, app, obj);
                break;
        }
        
        // Reset shadow
        p.drawingContext.shadowBlur = 0;
        p.drawingContext.globalAlpha = 1;
        
        // Draw label
        if (obj.showLabel && obj.label) {
            drawLabel(p, app, obj);
        }
    }
    
    function drawPoint(p, app, obj) {
        const r = obj.radius / app.scale;
        const x = obj.x;
        const y = obj.y;
        
        if (obj.style === 'cross') {
            p.noFill();
            p.line(x - r, y - r, x + r, y + r);
            p.line(x - r, y + r, x + r, y - r);
        } else if (obj.style === 'outlined') {
            p.noFill();
            p.ellipse(x, y, r * 2, r * 2);
        } else {
            // filled
            p.ellipse(x, y, r * 2, r * 2);
        }
    }
    
    function drawSegment(p, app, obj) {
        const coords = obj.getCoords(app.scene.pointsMap);
        if (!coords.p1 || !coords.p2) return;
        
        p.line(coords.p1.x, coords.p1.y, coords.p2.x, coords.p2.y);
        
        // Draw markers for congruence
        if (obj.markers && obj.markers.length > 0) {
            drawSegmentMarkers(p, app, coords.p1, coords.p2, obj.markers);
        }
    }
    
    function drawSegmentMarkers(p, app, p1, p2, markers) {
        const cx = (p1.x + p2.x) / 2;
        const cy = (p1.y + p2.y) / 2;
        const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
        const perpAngle = angle + Math.PI / 2;
        const markerSize = 6 / app.scale;
        
        markers.forEach((marker, i) => {
            const offset = (i - (markers.length - 1) / 2) * 8 / app.scale;
            const mx = cx + Math.cos(perpAngle) * offset;
            const my = cy + Math.sin(perpAngle) * offset;
            
            p.push();
            p.translate(mx, my);
            p.rotate(perpAngle);
            
            if (marker === '>' || marker === '>>') {
                // Single or double tick
                p.line(0, -markerSize, 0, markerSize);
                if (marker === '>>') {
                    p.line(3/app.scale, -markerSize, 3/app.scale, markerSize);
                }
            } else if (marker === '|' || marker === '||') {
                // Perpendicular tick
                p.line(-markerSize, 0, markerSize, 0);
                if (marker === '||') {
                    p.line(-markerSize, 3/app.scale, markerSize, 3/app.scale);
                }
            }
            p.pop();
        });
    }
    
    function drawLine(p, app, obj) {
        const coords = obj.getCoords(app.scene.pointsMap);
        if (!coords.p1 || !coords.p2) return;
        
        const bounds = app.getVisibleBounds();
        
        // Calculate intersection with bounds
        const x1 = coords.p1.x, y1 = coords.p1.y;
        const x2 = coords.p2.x, y2 = coords.p2.y;
        
        if (obj.extend) {
            // Extend to bounds
            const intersections = lineBoundsIntersection(x1, y1, x2, y2, bounds);
            if (intersections.length === 2) {
                p.line(intersections[0].x, intersections[0].y, intersections[1].x, intersections[1].y);
            }
        } else {
            p.line(x1, y1, x2, y2);
        }
    }
    
    function lineBoundsIntersection(x1, y1, x2, y2, bounds) {
        const results = [];
        const dx = x2 - x1;
        const dy = y2 - y1;
        
        if (Math.abs(dx) > 0.0001) {
            // Left edge
            const t = (bounds.minX - x1) / dx;
            const y = y1 + t * dy;
            if (t >= 0 && y >= bounds.minY && y <= bounds.maxY) results.push({x: bounds.minX, y});
            // Right edge
            const t2 = (bounds.maxX - x1) / dx;
            const y2 = y1 + t2 * dy;
            if (t2 >= 0 && y2 >= bounds.minY && y2 <= bounds.maxY) results.push({x: bounds.maxX, y: y2});
        }
        
        if (Math.abs(dy) > 0.0001) {
            // Top edge
            const t = (bounds.minY - y1) / dy;
            const x = x1 + t * dx;
            if (t >= 0 && x >= bounds.minX && x <= bounds.maxX) results.push({x, y: bounds.minY});
            // Bottom edge
            const t2 = (bounds.maxY - y1) / dy;
            const x2 = x1 + t2 * dx;
            if (t2 >= 0 && x2 >= bounds.minX && x2 <= bounds.maxX) results.push({x: x2, y: bounds.maxY});
        }
        
        // Remove duplicates and sort
        const unique = [];
        results.forEach(r => {
            if (!unique.some(u => Math.abs(u.x - r.x) < 0.01 && Math.abs(u.y - r.y) < 0.01)) {
                unique.push(r);
            }
        });
        
        return unique;
    }
    
    function drawRay(p, app, obj) {
        const coords = obj.getCoords(app.scene.pointsMap);
        if (!coords.origin || !coords.through) return;
        
        const bounds = app.getVisibleBounds();
        const x1 = coords.origin.x, y1 = coords.origin.y;
        const x2 = coords.through.x, y2 = coords.through.y;
        
        const intersections = lineBoundsIntersection(x1, y1, x2, y2, bounds);
        if (intersections.length > 0) {
            // Find the one in the ray direction
            const dx = x2 - x1, dy = y2 - y1;
            let best = null;
            let bestT = Infinity;
            
            intersections.forEach(i => {
                const t = Math.abs(dx) > Math.abs(dy) ? (i.x - x1) / dx : (i.y - y1) / dy;
                if (t > 0 && t < bestT) {
                    bestT = t;
                    best = i;
                }
            });
            
            if (best) {
                p.line(x1, y1, best.x, best.y);
                
                // Arrow head
                const angle = Math.atan2(best.y - y1, best.x - x1);
                const arrowSize = 10 / app.scale;
                p.push();
                p.translate(best.x, best.y);
                p.rotate(angle);
                p.fill(p.strokeColor());
                p.noStroke();
                p.triangle(0, 0, -arrowSize, -arrowSize/2, -arrowSize, arrowSize/2);
                p.pop();
            }
        }
    }
    
    function drawCircle(p, app, obj) {
        const coords = obj.getCoords(app.scene.pointsMap);
        if (!coords.center) return;
        
        const radius = obj.getRadius(app.scene.pointsMap);
        if (radius > 0) {
            p.ellipse(coords.center.x, coords.center.y, radius * 2, radius * 2);
        }
    }
    
    function drawArc(p, app, obj) {
        const coords = obj.getCoords(app.scene.pointsMap);
        if (!coords.center || !coords.startPoint || !coords.endPoint) return;
        
        const radius = obj.getRadius(app.scene.pointsMap);
        const angles = obj.getAngles(app.scene.pointsMap);
        
        let startAngle = angles.start;
        let endAngle = angles.end;
        
        if (obj.clockwise) {
            [startAngle, endAngle] = [endAngle, startAngle];
        }
        
        p.arc(coords.center.x, coords.center.y, radius * 2, radius * 2, startAngle, endAngle, p.OPEN);
    }
    
    function drawPolygon(p, app, obj) {
        const coords = obj.getCoords(app.scene.pointsMap);
        if (coords.length < 2) return;
        
        p.beginShape();
        coords.forEach(pt => {
            p.vertex(pt.x, pt.y);
        });
        if (obj.closed) {
            p.endShape(p.CLOSE);
        } else {
            p.endShape();
        }
    }
    
    function drawAngle(p, app, obj) {
        const coords = obj.getCoords(app.scene.pointsMap);
        if (!coords.vertex || !coords.point1 || !coords.point2) return;
        
        const v = coords.vertex;
        const p1 = coords.point1;
        const p2 = coords.point2;
        
        const r = obj.radius / app.scale;
        const a1 = Math.atan2(p1.y - v.y, p1.x - v.x);
        const a2 = Math.atan2(p2.y - v.y, p2.x - v.x);
        
        // Draw angle arc
        p.noFill();
        p.arc(v.x, v.y, r * 2, r * 2, a1, a2);
        
        // Draw angle lines (short segments)
        p.strokeWeight(1 / app.scale);
        p.line(v.x, v.y, v.x + Math.cos(a1) * r * 0.7, v.y + Math.sin(a1) * r * 0.7);
        p.line(v.x, v.y, v.x + Math.cos(a2) * r * 0.7, v.y + Math.sin(a2) * r * 0.7);
    }
    
    function drawText(p, app, obj) {
        p.fill(p.color(obj.color));
        p.noStroke();
        p.textSize(obj.fontSize / app.scale);
        p.textFont(obj.fontFamily === 'serif' ? 'Georgia' : obj.fontFamily === 'monospace' ? 'Monospace' : 'Arial');
        
        if (obj.fontWeight === 'bold') p.textStyle(p.BOLD);
        else if (obj.fontStyle === 'italic') p.textStyle(p.ITALIC);
        else p.textStyle(p.NORMAL);
        
        if (obj.align === 'center') p.textAlign(p.CENTER, p.CENTER);
        else if (obj.align === 'right') p.textAlign(p.RIGHT, p.CENTER);
        else p.textAlign(p.LEFT, p.CENTER);
        
        if (obj.rotation !== 0) {
            p.push();
            p.translate(obj.x, obj.y);
            p.rotate(obj.rotation * Math.PI / 180);
            p.text(obj.text, 0, 0);
            p.pop();
        } else {
            p.text(obj.text, obj.x, obj.y);
        }
    }
    
    function drawLabel(p, app, obj) {
        let labelX = obj.x;
        let labelY = obj.y;
        let offset = (obj.radius || 10) + 4;
        
        if (obj.type !== 'point') {
            const bounds = obj.getBounds ? obj.getBounds(app.scene.pointsMap) : obj.getBounds();
            if (bounds) {
                labelX = bounds.x + bounds.w / 2;
                labelY = bounds.y - 5;
            }
        }
        
        p.fill(50, 50, 50);
        p.noStroke();
        p.textSize(12 / app.scale);
        p.textFont('Georgia');
        p.textStyle(p.NORMAL);
        p.textAlign(p.CENTER, p.BOTTOM);
        
        // Draw background for readability
        const textW = p.textWidth(obj.label);
        const textH = 14 / app.scale;
        p.fill(255, 255, 255, 200);
        p.noStroke();
        p.rect(labelX - textW/2 - 2/app.scale, labelY - textH - 2/app.scale, textW + 4/app.scale, textH + 4/app.scale, 2/app.scale);
        
        p.fill(50, 50, 50);
        p.text(obj.label, labelX, labelY);
    }
};

// =========================================
// Application Class
// =========================================
class GeoDrawApp {
    constructor() {
        this.scene = new GeoDraw.GeometryScene();
        this.ui = null;
        this.width = 800;
        this.height = 600;
        this.scale = 1;
        this.offsetX = 0;
        this.offsetY = 0;
        this.showGrid = true;
        this.needsRender = true;
        this.currentLayer = 'default';
        this.draggedObject = null;
        
        // DOM elements
        this.mainCanvas = null;
        this.canvas = null; // alias for mainCanvas
        this.overlayCanvas = null;
        this.overlayCtx = null;
        this.canvasWrapper = document.getElementById('canvasWrapper');
        this.canvasWrapperRect = this.canvasWrapper.getBoundingClientRect();
        
        // Temp objects for multi-click tools
        this.tempPoint = null;
        this.arcCenter = null;
        this.arcStart = null;
    }
    
    init(width, height) {
        this.width = width;
        this.height = height;
        
        // Initialize UI controller
        this.ui = new GeoDraw.UIController(this);
        
        // Welcome message
        this.ui.setStatus('Chào mừng đến GeoDraw! Chọn công cụ để bắt đầu vẽ.');
        
        // Initial render
        this.render();
    }
    
    render() {
        this.needsRender = true;
        // p5.js will call draw() automatically
    }
    
    resize() {
        const wrapper = this.canvasWrapper;
        const newWidth = wrapper.clientWidth;
        const newHeight = wrapper.clientHeight;
        
        if (newWidth !== this.width || newHeight !== this.height) {
            this.width = newWidth;
            this.height = newHeight;
            
            // Resize p5 canvas
            if (window.p5Instance) {
                window.p5Instance.resizeCanvas(newWidth, newHeight);
            }
            
            // Resize overlay
            this.overlayCanvas.width = newWidth;
            this.overlayCanvas.height = newHeight;
            
            this.render();
        }
        
        this.canvasWrapperRect = this.canvasWrapper.getBoundingClientRect();
    }
    
    // Coordinate transformations
    screenToCanvas(screenX, screenY) {
        return {
            x: (screenX - this.canvasWrapperRect.left) / this.scale - this.offsetX,
            y: (screenY - this.canvasWrapperRect.top) / this.scale - this.offsetY
        };
    }
    
    canvasToScreen(canvasX, canvasY) {
        return {
            x: (canvasX + this.offsetX) * this.scale + this.canvasWrapperRect.left,
            y: (canvasY + this.offsetY) * this.scale + this.canvasWrapperRect.top
        };
    }
    
    getVisibleBounds() {
        const minX = -this.offsetX / this.scale;
        const minY = -this.offsetY / this.scale;
        const maxX = (this.width - this.offsetX) / this.scale;
        const maxY = (this.height - this.offsetY) / this.scale;
        
        return { minX, minY, maxX, maxY };
    }
    
    // Zoom & Pan
    zoom(factor, centerX = null, centerY = null) {
        const oldScale = this.scale;
        this.scale = Math.max(0.1, Math.min(10, this.scale * factor));
        
        if (centerX !== null && centerY !== null) {
            // Zoom towards mouse position
            const canvasCenter = this.screenToCanvas(centerX, centerY);
            this.offsetX = centerX - this.canvasWrapperRect.left - canvasCenter.x * this.scale;
            this.offsetY = centerY - this.canvasWrapperRect.top - canvasCenter.y * this.scale;
        }
        
        this.updateZoomUI();
        this.render();
    }
    
    zoomReset() {
        // Fit all objects
        const objects = this.scene.getAllObjects().filter(o => o.visible);
        if (objects.length === 0) {
            this.scale = 1;
            this.offsetX = this.width / 2;
            this.offsetY = this.height / 2;
        } else {
            let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            
            objects.forEach(obj => {
                const bounds = obj.getBounds ? obj.getBounds(this.scene.pointsMap) : obj.getBounds();
                if (bounds && bounds.w > 0) {
                    minX = Math.min(minX, bounds.x);
                    minY = Math.min(minY, bounds.y);
                    maxX = Math.max(maxX, bounds.x + bounds.w);
                    maxY = Math.max(maxY, bounds.y + bounds.h);
                }
            });
            
            if (minX === Infinity) {
                this.scale = 1;
                this.offsetX = this.width / 2;
                this.offsetY = this.height / 2;
            } else {
                const objWidth = maxX - minX;
                const objHeight = maxY - minY;
                const padding = 50;
                
                const scaleX = (this.width - padding * 2) / objWidth;
                const scaleY = (this.height - padding * 2) / objHeight;
                this.scale = Math.min(scaleX, scaleY, 5);
                
                this.offsetX = this.width / 2 - (minX + maxX) / 2 * this.scale;
                this.offsetY = this.height / 2 - (minY + maxY) / 2 * this.scale;
            }
        }
        
        this.updateZoomUI();
        this.render();
    }
    
    updateZoomUI() {
        const zoomLevel = document.getElementById('zoomLevel');
        if (zoomLevel) {
            zoomLevel.textContent = `${Math.round(this.scale * 100)}%`;
        }
    }
    
    // Pan
    pan(dx, dy) {
        this.offsetX += dx;
        this.offsetY += dy;
        this.render();
    }
    
    // Move selected objects
    moveSelected(dx, dy) {
        const selected = this.scene.getSelected();
        if (selected.length === 0) return;
        
        this.scene.history.beginBatch();
        selected.forEach(obj => {
            if (typeof obj.move === 'function') {
                const oldX = obj.x, oldY = obj.y;
                obj.move(dx, dy);
                this.scene.history.recordMove(obj.id, oldX, oldY, obj.x, obj.y);
            }
        });
        this.scene.history.endBatch();
    }
    
    // Undo/Redo
    undo() {
        if (this.scene.history.undo()) {
            this.ui.setStatus('Đã hoàn tác');
            this.render();
            this.ui.updateLayerList();
            this.ui.updatePropertyPanel();
            this.ui.updateTikZPreview();
        }
    }
    
    redo() {
        if (this.scene.history.redo()) {
            this.ui.setStatus('Đã làm lại');
            this.render();
            this.ui.updateLayerList();
            this.ui.updatePropertyPanel();
            this.ui.updateTikZPreview();
        }
    }
    
    // Save/Load
    saveToFile() {
        const data = this.scene.toJSON();
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `geodraw_${Date.now()}.json`;
        a.click();
        URL.revokeObjectURL(url);
        this.ui.setStatus('Đã lưu file dự án');
    }
    
    loadFromFile(file) {
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const data = JSON.parse(e.target.result);
                this.scene = GeoDraw.GeometryScene.fromJSON(data);
                this.ui.scene = this.scene;
                this.ui.updateLayerList();
                this.ui.updatePropertyPanel();
                this.ui.updateTikZPreview();
                this.zoomReset();
                this.ui.setStatus('Đã tải dự án');
            } catch (err) {
                console.error('Load error:', err);
                this.ui.setStatus('Lỗi tải file');
            }
        };
        reader.readAsText(file);
    }
    
    // New document
    newDocument() {
        if (confirm('Tạo mới? Các thay đổi chưa lưu sẽ mất.')) {
            this.scene = new GeoDraw.GeometryScene();
            this.ui.scene = this.scene;
            this.ui.updateLayerList();
            this.ui.updatePropertyPanel();
            this.ui.updateTikZPreview();
            this.zoomReset();
            this.ui.setStatus('Đã tạo tài liệu mới');
        }
    }
}

// =========================================
// Initialize on DOM Ready
// =========================================
document.addEventListener('DOMContentLoaded', () => {
    app = new GeoDrawApp();
    window.p5Instance = new p5(sketch);
    window.app = app; // Global access for debugging
    
    // Add file input for loading
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.json';
    fileInput.style.display = 'none';
    fileInput.addEventListener('change', (e) => {
        if (e.target.files[0]) {
            app.loadFromFile(e.target.files[0]);
        }
    });
    document.body.appendChild(fileInput);
    
    // Add Ctrl+O for open
    document.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'o') {
            e.preventDefault();
            fileInput.click();
        }
        if ((e.ctrlKey || e.metaKey) && e.key === 's') {
            e.preventDefault();
            app.saveToFile();
        }
        if ((e.ctrlKey || e.metaKey) && e.key === 'n') {
            e.preventDefault();
            app.newDocument();
        }
    });
    
    // Touch support for mobile
    let touchStart = null;
    app.mainCanvas.elt.addEventListener('touchstart', (e) => {
        if (e.touches.length === 1) {
            touchStart = {
                x: e.touches[0].clientX,
                y: e.touches[0].clientY
            };
        } else if (e.touches.length === 2) {
            // Two finger pan
            touchStart = 'pan';
        }
    }, { passive: false });
    
    app.mainCanvas.elt.addEventListener('touchmove', (e) => {
        e.preventDefault();
        if (touchStart === 'pan' && e.touches.length === 2) {
            // Pan with two fingers
            const dx = (e.touches[0].clientX + e.touches[1].clientX) / 2 - touchStart.x;
            const dy = (e.touches[0].clientY + e.touches[1].clientY) / 2 - touchStart.y;
            // Not implemented fully
        }
    }, { passive: false });
});

// =========================================
// Export for global access
// =========================================
window.GeoDraw = window.GeoDraw || {};
window.GeoDraw.GeoDrawApp = GeoDrawApp;