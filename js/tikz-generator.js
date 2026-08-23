/**
 * GeoDraw - TikZ Code Generator
 * Chuyển đổi hình học sang mã TikZ (tkz-euclide)
 */

const TikZGenerator = (function() {
    // =========================================
    // Configuration
    // =========================================
    const config = {
        standalone: true,
        preamble: true,
        comments: true,
        colors: true,
        grid: false,
        coordinates: false,
        decimalPlaces: 2
    };
    
    // Color mapping (CSS to LaTeX)
    const colorMap = {
        '#1e1e1e': 'black',
        '#ffffff': 'white',
        '#ff0000': 'red',
        '#00ff00': 'green',
        '#0000ff': 'blue',
        '#ffff00': 'yellow',
        '#ff00ff': 'magenta',
        '#00ffff': 'cyan',
        '#ffa500': 'orange',
        '#800080': 'purple',
        '#008000': 'darkgreen',
        '#800000': 'maroon',
        '#000080': 'navy',
        '#808080': 'gray',
        '#c0c0c0': 'lightgray'
    };
    
    // =========================================
    // Helper Functions
    // =========================================
    function fmt(num) {
        if (Math.abs(num) < 0.0001) return '0';
        return Number(num.toFixed(config.decimalPlaces)).toString();
    }
    
    function cssColorToLatex(cssColor) {
        if (!cssColor || cssColor === 'transparent') return 'black';
        const normalized = cssColor.toLowerCase();
        if (colorMap[normalized]) return colorMap[normalized];
        // Return as RGB if hex
        if (normalized.startsWith('#')) {
            return `RGB{${parseInt(normalized.substr(1,2),16)},${parseInt(normalized.substr(3,2),16)},${parseInt(normalized.substr(5,2),16)}}`;
        }
        return 'black';
    }
    
    function getPointCoord(point, pointsMap) {
        if (!point) return null;
        if (point instanceof GeoDraw.GeoPoint) {
            return { x: point.x, y: point.y, id: point.id, label: point.label };
        }
        if (typeof point === 'string') {
            const p = pointsMap.get(point);
            return p ? { x: p.x, y: p.y, id: p.id, label: p.label } : null;
        }
        if (point.x !== undefined && point.y !== undefined) {
            return { x: point.x, y: point.y, id: point.id, label: point.label };
        }
        return null;
    }
    
    function getLabel(point, pointsMap, defaultLabel) {
        const coord = getPointCoord(point, pointsMap);
        if (coord && coord.label) return coord.label;
        return defaultLabel || 'P';
    }
    
    // =========================================
    // Generate TikZ for each object type
    // =========================================
    
    function generatePoint(obj, pointsMap, lines) {
        const label = obj.label || getLabel(obj, pointsMap);
        const x = fmt(obj.x);
        const y = fmt(obj.y);
        
        if (config.comments) lines.push(`% Point ${label}`);
        
        const color = config.colors ? cssColorToLatex(obj.color) : 'black';
        const fillColor = config.colors && obj.fillColor !== 'transparent' 
            ? cssColorToLatex(obj.fillColor) 
            : color;
        
        let cmd = `\\tkzDefPoint(${x},${y}){${label}}`;
        lines.push(cmd);
        
        // Draw point
        let drawCmd = `\\tkzDrawPoint[color=${color},fill=${fillColor},size=${fmt(obj.radius * 0.5)}](${label})`;
        lines.push(drawCmd);
        
        // Label
        if (obj.showLabel && label) {
            let pos = 'above right';
            // Determine best position based on nearby objects
            lines.push(`\\tkzLabelPoint[${pos}](${label}){\\$${label}\\$}`);
        }
    }
    
    function generateSegment(obj, pointsMap, lines) {
        const coords = obj.getCoords(pointsMap);
        if (!coords.p1 || !coords.p2) return;
        
        const label1 = coords.p1.label || getLabel(obj.p1, pointsMap);
        const label2 = coords.p2.label || getLabel(obj.p2, pointsMap);
        
        if (config.comments) lines.push(`% Segment ${label1}${label2}`);
        
        const color = config.colors ? cssColorToLatex(obj.color) : 'black';
        let style = `color=${color},line width=${fmt(obj.strokeWidth * 0.4)}pt`;
        
        if (obj.dashPattern && obj.dashPattern.length > 0) {
            style += `,dashed`;
        }
        
        // Add markers for congruence
        if (obj.markers && obj.markers.length > 0) {
            obj.markers.forEach((marker, i) => {
                if (marker === '>') style += `,mark=|`;
                else if (marker === '>>') style += `,mark=||`;
                else if (marker === '|') style += `,mark=|`;
                else if (marker === '||') style += `,mark=||`;
            });
        }
        
        lines.push(`\\tkzDrawSegment[${style}](${label1},${label2})`);
        
        // Show length
        if (obj.showLength) {
            const len = obj.length(pointsMap);
            const mid = obj.midpoint(pointsMap);
            lines.push(`\\tkzLabelSegment[above](${label1},${label2}){\\$${fmt(len)}\\$}`);
        }
        
        // Labels for endpoints
        if (coords.p1.showLabel) {
            lines.push(`\\tkzLabelPoint[below left](${label1}){\\$${label1}\\$}`);
        }
        if (coords.p2.showLabel) {
            lines.push(`\\tkzLabelPoint[below right](${label2}){\\$${label2}\\$}`);
        }
    }
    
    function generateLine(obj, pointsMap, lines) {
        const coords = obj.getCoords(pointsMap);
        if (!coords.p1 || !coords.p2) return;
        
        const label1 = coords.p1.label || getLabel(obj.p1, pointsMap);
        const label2 = coords.p2.label || getLabel(obj.p2, pointsMap);
        
        if (config.comments) lines.push(`% Line ${label1}${label2}`);
        
        const color = config.colors ? cssColorToLatex(obj.color) : 'black';
        const style = `color=${color},line width=${fmt(obj.strokeWidth * 0.4)}pt`;
        
        // For infinite line, use tkzDrawLine
        if (obj.extend) {
            lines.push(`\\tkzDrawLine[${style},add=1 and 1](${label1},${label2})`);
        } else {
            lines.push(`\\tkzDrawSegment[${style}](${label1},${label2})`);
        }
        
        // Label the line
        if (obj.label) {
            lines.push(`\\tkzLabelLine[above](${label1},${label2}){\\$${obj.label}\\$}`);
        }
    }
    
    function generateRay(obj, pointsMap, lines) {
        const coords = obj.getCoords(pointsMap);
        if (!coords.origin || !coords.through) return;
        
        const labelO = coords.origin.label || getLabel(obj.origin, pointsMap);
        const labelT = coords.through.label || getLabel(obj.through, pointsMap);
        
        if (config.comments) lines.push(`% Ray ${labelO}${labelT}`);
        
        const color = config.colors ? cssColorToLatex(obj.color) : 'black';
        const style = `color=${color},line width=${fmt(obj.strokeWidth * 0.4)}pt,->`;
        
        lines.push(`\\tkzDrawRay[${style}](${labelO},${labelT})`);
    }
    
    function generateCircle(obj, pointsMap, lines) {
        const coords = obj.getCoords(pointsMap);
        if (!coords.center) return;
        
        const centerLabel = coords.center.label || getLabel(obj.center, pointsMap);
        const radius = obj.getRadius(pointsMap);
        
        if (config.comments) lines.push(`% Circle center ${centerLabel}, radius ${fmt(radius)}`);
        
        const color = config.colors ? cssColorToLatex(obj.color) : 'black';
        const fillColor = config.colors && obj.fillColor !== 'transparent' 
            ? cssColorToLatex(obj.fillColor) 
            : 'none';
        const style = `color=${color},line width=${fmt(obj.strokeWidth * 0.4)}pt`;
        
        if (fillColor !== 'none') {
            lines.push(`\\tkzDrawCircle[${style},fill=${fillColor},fill opacity=${obj.fillOpacity}](${centerLabel},${fmt(radius)})`);
        } else {
            lines.push(`\\tkzDrawCircle[${style}](${centerLabel},${fmt(radius)})`);
        }
        
        // Label center
        if (coords.center.showLabel) {
            lines.push(`\\tkzLabelPoint[below left](${centerLabel}){\\$${centerLabel}\\$}`);
        }
        
        // Label radius point if exists
        if (coords.radiusPoint && coords.radiusPoint.showLabel) {
            const rLabel = coords.radiusPoint.label || getLabel(obj.radiusPoint, pointsMap);
            lines.push(`\\tkzLabelPoint[above right](${rLabel}){\\$${rLabel}\\$}`);
        }
    }
    
    function generateArc(obj, pointsMap, lines) {
        const coords = obj.getCoords(pointsMap);
        if (!coords.center || !coords.startPoint || !coords.endPoint) return;
        
        const centerLabel = coords.center.label || getLabel(obj.center, pointsMap);
        const startLabel = coords.startPoint.label || getLabel(obj.startPoint, pointsMap);
        const endLabel = coords.endPoint.label || getLabel(obj.endPoint, pointsMap);
        const radius = obj.getRadius(pointsMap);
        
        if (config.comments) lines.push(`% Arc ${startLabel}${centerLabel}${endLabel}`);
        
        const color = config.colors ? cssColorToLatex(obj.color) : 'black';
        const style = `color=${color},line width=${fmt(obj.strokeWidth * 0.4)}pt`;
        
        // Determine angle direction
        const angles = obj.getAngles(pointsMap);
        let startAngle = fmt(GeoDraw.Utils.rad2deg(angles.start));
        let endAngle = fmt(GeoDraw.Utils.rad2deg(angles.end));
        
        if (obj.clockwise) {
            // Swap for clockwise
            [startAngle, endAngle] = [endAngle, startAngle];
        }
        
        lines.push(`\\tkzDrawArc[${style}](${centerLabel},${fmt(radius)})(${startAngle},${endAngle})`);
        
        // Show angle measure
        if (obj.showAngle) {
            const angleDeg = obj.getAngleDegrees ? obj.getAngleDegrees(pointsMap) : 
                Math.abs(GeoDraw.Utils.rad2deg(angles.end - angles.start));
            lines.push(`\\tkzLabelAngle[pos=0.7](${startLabel},${centerLabel},${endLabel}){\\$${fmt(angleDeg)}^{\\circ}\\$}`);
        }
    }
    
    function generatePolygon(obj, pointsMap, lines) {
        const coords = obj.getCoords(pointsMap);
        if (coords.length < 3) return;
        
        const labels = coords.map(p => p.label || getLabel(p, pointsMap));
        
        if (config.comments) lines.push(`% Polygon ${labels.join('')}`);
        
        const color = config.colors ? cssColorToLatex(obj.color) : 'black';
        const fillColor = config.colors && obj.fillColor !== 'transparent' 
            ? cssColorToLatex(obj.fillColor) 
            : 'none';
        const style = `color=${color},line width=${fmt(obj.strokeWidth * 0.4)}pt`;
        
        if (fillColor !== 'none') {
            lines.push(`\\tkzDrawPolygon[${style},fill=${fillColor},fill opacity=${obj.fillOpacity}](${labels.join(',')})`);
        } else {
            lines.push(`\\tkzDrawPolygon[${style}](${labels.join(',')})`);
        }
        
        // Label vertices
        coords.forEach((p, i) => {
            if (p.showLabel) {
                const pos = ['below left', 'below right', 'above right', 'above left'][i % 4];
                lines.push(`\\tkzLabelPoint[${pos}](${labels[i]}){\\$${labels[i]}\\$}`);
            }
        });
        
        // Show area/perimeter
        if (obj.showArea) {
            const area = obj.area(pointsMap);
            const centroid = getPolygonCentroid(coords);
            lines.push(`\\node at (${fmt(centroid.x)},${fmt(centroid.y)}) {\\$A=${fmt(area)}\\$};`);
        }
        if (obj.showPerimeter) {
            const perim = obj.perimeter(pointsMap);
            lines.push(`% Perimeter: ${fmt(perim)}`);
        }
    }
    
    function getPolygonCentroid(points) {
        let x = 0, y = 0;
        points.forEach(p => { x += p.x; y += p.y; });
        return { x: x / points.length, y: y / points.length };
    }
    
    function generateAngle(obj, pointsMap, lines) {
        const coords = obj.getCoords(pointsMap);
        if (!coords.vertex || !coords.point1 || !coords.point2) return;
        
        const vLabel = coords.vertex.label || getLabel(obj.vertex, pointsMap);
        const p1Label = coords.point1.label || getLabel(obj.point1, pointsMap);
        const p2Label = coords.point2.label || getLabel(obj.point2, pointsMap);
        
        if (config.comments) lines.push(`% Angle ${p1Label}${vLabel}${p2Label}`);
        
        const color = config.colors ? cssColorToLatex(obj.color) : 'black';
        const style = `color=${color},line width=${fmt(obj.strokeWidth * 0.4)}pt`;
        
        // Draw angle mark
        lines.push(`\\tkzMarkAngle[${style},size=${fmt(obj.radius * 0.02)}](${p1Label},${vLabel},${p2Label})`);
        
        // Label angle measure
        if (obj.showMeasure) {
            const angleDeg = obj.getAngleDegrees(pointsMap);
            lines.push(`\\tkzLabelAngle[pos=0.9](${p1Label},${vLabel},${p2Label}){\\$${fmt(angleDeg)}^{\\circ}\\$}`);
        }
    }
    
    function generateText(obj, pointsMap, lines) {
        if (config.comments) lines.push(`% Text: ${obj.text.substring(0, 30)}`);
        
        const color = config.colors ? cssColorToLatex(obj.color) : 'black';
        const x = fmt(obj.x);
        const y = fmt(obj.y);
        
        let align = '';
        if (obj.align === 'center') align = 'anchor=center';
        else if (obj.align === 'right') align = 'anchor=east';
        else align = 'anchor=west';
        
        if (obj.rotation !== 0) {
            align += `,rotate=${fmt(obj.rotation)}`;
        }
        
        lines.push(`\\node[${align},color=${color},font=\\fontsize{${obj.fontSize}}{${obj.fontSize * 1.2}}\\selectfont] at (${x},${y}) {${escapeLatex(obj.text)};}`);
    }
    
    // =========================================
    // LaTeX escaping
    // =========================================
    function escapeLatex(text) {
        return text
            .replace(/\\/g, '\\textbackslash{}')
            .replace(/{/g, '\\{')
            .replace(/}/g, '\\}')
            .replace(/\$/g, '\\$')
            .replace(/&/g, '\\&')
            .replace(/%/g, '\\%')
            .replace(/#/g, '\\#')
            .replace(/_/g, '\\_')
            .replace(/\^/g, '\\textasciicircum{}')
            .replace(/~/g, '\\textasciitilde{}');
    }
    
    // =========================================
    // Main Generation Function
    // =========================================
    function generate(scene, options = {}) {
        // Merge options
        Object.assign(config, options);
        
        const lines = [];
        const pointsMap = new Map();
        
        // Collect all points first
        scene.getAllObjects().forEach(obj => {
            if (obj.type === 'point') {
                pointsMap.set(obj.id, obj);
            }
        });
        
        // Also collect points referenced by other objects
        scene.getAllObjects().forEach(obj => {
            if (obj.type !== 'point') {
                const coords = obj.getCoords ? obj.getCoords(scene.pointsMap) : {};
                Object.values(coords).forEach(p => {
                    if (p && p.id && !pointsMap.has(p.id)) {
                        pointsMap.set(p.id, p);
                    }
                });
            }
        });
        
        // Sort objects by zIndex
        const sortedObjects = scene.getAllObjects()
            .filter(o => o.visible)
            .sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0));
        
        // =========================================
        // Preamble
        // =========================================
        if (config.standalone) {
            lines.push('\\documentclass[border=10pt]{standalone}');
            lines.push('\\usepackage{tkz-euclide}');
            lines.push('\\usepackage[utf8]{inputenc}');
            lines.push('\\usepackage[T1]{fontenc}');
            lines.push('\\usetikzlibrary{calc,arrows.meta,decorations.markings}');
            lines.push('');
            lines.push('\\begin{document}');
            lines.push('');
        }
        
        if (config.preamble || config.standalone) {
            lines.push('\\begin{tikzpicture}');
            
            // Set coordinate bounds based on objects
            const bounds = calculateBounds(scene, pointsMap);
            if (bounds) {
                const pad = 2;
                lines.push(`  \\tkzInit[xmin=${fmt(bounds.minX - pad)},xmax=${fmt(bounds.maxX + pad)},ymin=${fmt(bounds.minY - pad)},ymax=${fmt(bounds.maxY + pad)}]`);
                lines.push(`  \\tkzClip`);
            }
            
            // Grid
            if (config.grid) {
                lines.push(`  \\tkzGrid`);
            }
            
            lines.push('');
        }
        
        // =========================================
        // Generate objects
        // =========================================
        sortedObjects.forEach(obj => {
            if (obj.locked) return;
            
            try {
                switch (obj.type) {
                    case 'point':
                        generatePoint(obj, pointsMap, lines);
                        break;
                    case 'segment':
                        generateSegment(obj, pointsMap, lines);
                        break;
                    case 'line':
                        generateLine(obj, pointsMap, lines);
                        break;
                    case 'ray':
                        generateRay(obj, pointsMap, lines);
                        break;
                    case 'circle':
                        generateCircle(obj, pointsMap, lines);
                        break;
                    case 'arc':
                        generateArc(obj, pointsMap, lines);
                        break;
                    case 'polygon':
                        generatePolygon(obj, pointsMap, lines);
                        break;
                    case 'angle':
                        generateAngle(obj, pointsMap, lines);
                        break;
                    case 'text':
                        generateText(obj, pointsMap, lines);
                        break;
                }
            } catch (e) {
                console.warn('Error generating TikZ for object:', obj.id, e);
                if (config.comments) lines.push(`% Error generating ${obj.type} ${obj.id}`);
            }
        });
        
        // =========================================
        // Closing
        // =========================================
        if (config.preamble || config.standalone) {
            lines.push('');
            lines.push('\\end{tikzpicture}');
        }
        
        if (config.standalone) {
            lines.push('');
            lines.push('\\end{document}');
        }
        
        return lines.join('\n');
    }
    
    function calculateBounds(scene, pointsMap) {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        let hasPoints = false;
        
        scene.getAllObjects().forEach(obj => {
            if (!obj.visible) return;
            
            if (obj.type === 'point') {
                minX = Math.min(minX, obj.x);
                maxX = Math.max(maxX, obj.x);
                minY = Math.min(minY, obj.y);
                maxY = Math.max(maxY, obj.y);
                hasPoints = true;
            } else if (obj.getBounds) {
                const bounds = obj.getBounds(pointsMap);
                if (bounds.w > 0 && bounds.h > 0) {
                    minX = Math.min(minX, bounds.x);
                    maxX = Math.max(maxX, bounds.x + bounds.w);
                    minY = Math.min(minY, bounds.y);
                    maxY = Math.max(maxY, bounds.y + bounds.h);
                    hasPoints = true;
                }
            }
        });
        
        if (!hasPoints) return null;
        
        // Ensure minimum size
        if (maxX - minX < 10) { maxX = minX + 10; }
        if (maxY - minY < 10) { maxY = minY + 10; }
        
        return { minX, maxX, minY, maxY };
    }
    
    // =========================================
    // Export functions
    // =========================================
    function generateStandalone(scene, options = {}) {
        return generate(scene, { ...options, standalone: true, preamble: true });
    }
    
    function generateFragment(scene, options = {}) {
        return generate(scene, { ...options, standalone: false, preamble: true });
    }
    
    function generateMinimal(scene, options = {}) {
        return generate(scene, { ...options, standalone: false, preamble: false, comments: false });
    }
    
    // Public API
    return {
        generate,
        generateStandalone,
        generateFragment,
        generateMinimal,
        setConfig: (newConfig) => Object.assign(config, newConfig),
        getConfig: () => ({ ...config })
    };
})();

// Export for global use
window.GeoDraw = window.GeoDraw || {};
window.GeoDraw.TikZGenerator = TikZGenerator;