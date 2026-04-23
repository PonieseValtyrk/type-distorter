
export const Presets = {
    "Cylinder Wrap": {
        code: `// Global Cylinder & Cone Wrap Projection
if (typeof item === 'undefined' || !item) return point;

var strength = lensData.params.strength || 0;
var difference = lensData.params.difference || 0;

// 如果强度为0，相当于平面，直接返回
if (Math.abs(strength) < 0.001) return item; 

// 【关键修改】使用 paper.view.bounds 获取整个画布（屏幕）的边界，而不是局部图形边界
// 这样整个版面都在同一个圆柱坐标系下
var viewBounds = paper.view.bounds;
var midY = viewBounds.center.y;
var halfH = viewBounds.height / 2;

// 计算透镜 Y 坐标在屏幕中的相对位置 (-1 代表在最顶端，1 代表在最底端)
var lensYOffset = (center.y - midY) / halfH;

// taper 决定了圆锥的倾斜度
// 当 lens 偏上 (lensYOffset < 0) 时，taper 为正，屏幕上方半径缩小，下方放大
var taper = -lensYOffset * difference * 0.5; 

// 基础圆柱半径，强度越大半径越小（卷曲越厉害）
var baseR = 1000 / strength;

function projectPoint(px, py) {
    var dx = px - center.x; // X 轴相对透镜中心的距离
    var localY = (py - midY) / halfH; // 基于屏幕全局高度计算当前点的相对高度
    
    // 计算当前 Y 高度对应的局部圆柱半径
    // 限制最小系数为 0.01，防止交叉穿透产生负半径
    var rFactor = Math.max(0.01, 1 + localY * taper);
    var R = baseR * rFactor;
    
    // 计算在圆柱面上的弧度
    var theta = dx / R;
    
    // 投影回 2D 的 X 坐标 (正弦映射)
    var projectedX = center.x + R * Math.sin(theta);
    
    return new paper.Point(projectedX, py);
}

function processPath(path) {
    var segments = path.segments;
    for (var i = 0; i < segments.length; i++) {
        var seg = segments[i];
        var pt = seg.point;
        
        // 获取手柄的绝对世界坐标
        var absIn = pt.add(seg.handleIn);
        var absOut = pt.add(seg.handleOut);
        
        // 对中心点和手柄的绝对坐标分别进行全局投影
        var newPt = projectPoint(pt.x, pt.y);
        var newIn = projectPoint(absIn.x, absIn.y).subtract(newPt);
        var newOut = projectPoint(absOut.x, absOut.y).subtract(newPt);
        
        // 重新赋值
        seg.point = newPt;
        seg.handleIn = newIn;
        seg.handleOut = newOut;
    }
}

// 深度递归处理所有子节点，确保无论打组结构如何，都能处理到底层的 Path
function traverse(node) {
    if (node instanceof paper.CompoundPath || node instanceof paper.Group) {
        for (var j = 0; j < node.children.length; j++) {
            traverse(node.children[j]);
        }
    } else if (node instanceof paper.Path) {
        processPath(node);
    }
}

traverse(item);

return item;`,
        ui: `
params.radius = params.radius ?? 300; 
params.strength = params.strength ?? 1.5;
params.difference = params.difference ?? 1.0;

// Radius 参数保留在面板中，但标签提示其不生效
folder.addBinding(params, 'radius', { label: 'Radius (Inactive)', min: 10, max: 1000 });
folder.addBinding(params, 'strength', { label: 'Cylinder Bend', min: 0, max: 5 });
folder.addBinding(params, 'difference', { label: 'Cone Taper', min: 0, max: 2 });
        `
    },
    "Normal Push": {
        code: `// Item-based implementation
if (typeof item === 'undefined' || !item) return point;

// var radius = lensData.params.radius;
// var strength = lensData.params.strength;

// Helper to process a Path
function processPath(path) {
    var segments = path.segments;
    for (var i = 0; i < segments.length; i++) {
        var seg = segments[i];
        var pt = seg.point;
        
        var vec = pt.subtract(center);
        var dist = vec.length;
        
        if (dist < radius) {
            var r = 1 - (dist / radius);
            var falloff = r*r*(3 - 2*r); // Smoothstep
            
            // Get Normal
            // Note: getOffsetOf can be expensive. 
            // For better perf, we might want to pre-calculate, but here we just do it.
            var offset = path.getOffsetOf(pt);
            var n = path.getNormalAt(offset);
            
            if (n) {
                seg.point = pt.add(n.multiply(strength * 50 * falloff));
            }
        }
    }
}

if (item instanceof paper.CompoundPath) {
    for (var j = 0; j < item.children.length; j++) {
        processPath(item.children[j]);
    }
} else if (item instanceof paper.Path) {
    processPath(item);
}

return item;`,
        ui: `
params.radius = params.radius ?? 250;
params.strength = params.strength ?? 0.5;

folder.addBinding(params, 'radius', { min: 10, max: 1000 });
folder.addBinding(params, 'strength', { min: -5, max: 5 });
        `
    },
    // ...
    "Normal Push (Handles)": {
        code: `// Item-based implementation
if (typeof item === 'undefined' || !item) return point;

// var radius = lensData.params.radius;
// var strength = lensData.params.strength;
var counterwise = lensData.params.counterwise;
var handleExtend = lensData.params.handleExtend;

// Helper to process a Path
function processPath(path) {
    var segments = path.segments;
    for (var i = 0; i < segments.length; i++) {
        var seg = segments[i];
        var pt = seg.point;
        
        var vec = pt.subtract(center);
        var dist = vec.length;
        
        if (dist < radius) {
            var r = 1 - (dist / radius);
            var falloff = r*r*(3 - 2*r); // Smoothstep
            
            // Get Normal - Improved for Sharp Corners
            var n = null;
            var nIn = null;
            var nOut = null;
            
            if (seg.curve) {
                nOut = seg.curve.getNormalAtTime(0);
            }
            
            var prev = seg.previous;
            if (prev && prev.curve) {
                nIn = prev.curve.getNormalAtTime(1);
            }
            
            if (nIn && nOut) {
                n = nIn.add(nOut).normalize();
            } else if (nIn) {
                n = nIn;
            } else if (nOut) {
                n = nOut;
            }
            
            if (n) {
                if (counterwise) {
                    n = n.multiply(-1);
                }

                // Move Point
                seg.point = pt.add(n.multiply(strength * 50 * falloff));

                // Scale Handles
                var hFactor = handleExtend * 0.02; 
                var scaleFactor = strength;
                
                var invertPush = counterwise;
                var isClockwise = path.clockwise;
                if (invertPush != isClockwise) scaleFactor *= -1;   

                var scale = 1 + ((scaleFactor * hFactor) * falloff);
                
                seg.handleIn = seg.handleIn.multiply(scale);
                seg.handleOut = seg.handleOut.multiply(scale);
            }
        }
    }
}

if (item instanceof paper.CompoundPath) {
    for (var j = 0; j < item.children.length; j++) {
        processPath(item.children[j]);
    }
} else if (item instanceof paper.Path) {
    processPath(item);
}

return item;`,
        ui: `
params.radius = params.radius ?? 250;
params.strength = params.strength ?? 0.5;
params.counterwise = params.counterwise ?? false;
params.handleExtend = params.handleExtend ?? 0;

folder.addBinding(params, 'radius', { min: 10, max: 1000 });
folder.addBinding(params, 'strength', { min: -5, max: 5 });
folder.addBinding(params, 'counterwise', { label: 'Counterwise' });
folder.addBinding(params, 'handleExtend', { label: 'Handle Extend', min: -100, max: 100 });
        `
    },
    // ...
    "Normal Push (Harmonized)": {
        code: `// Item-based implementation with Handle Harmonization
if (typeof item === 'undefined' || !item) return point;

// var radius = lensData.params.radius;
// var strength = lensData.params.strength;
var counterwise = lensData.params.counterwise;

// Helper to get array of points to avoid immediate mutation affecting neighbors
function getNewPoints(path) {
    var segments = path.segments;
    var newPoints = [];
    var falloffs = [];
    
    for (var i = 0; i < segments.length; i++) {
        var seg = segments[i];
        var pt = seg.point;
        
        var vec = pt.subtract(center);
        var dist = vec.length;
        
        if (dist < radius) {
            var r = 1 - (dist / radius);
            var falloff = r*r*(3 - 2*r); // Smoothstep
            falloffs[i] = falloff;
            
            var n = null;
            var nIn = null;
            var nOut = null;
            
            if (seg.curve) nOut = seg.curve.getNormalAtTime(0);
            var prev = seg.previous;
            if (prev && prev.curve) nIn = prev.curve.getNormalAtTime(1);
            
            if (nIn && nOut) {
                n = nIn.add(nOut).normalize();
            } else if (nIn) {
                n = nIn;
            } else if (nOut) {
                n = nOut;
            }
            
            if (n) {
                if (counterwise) n = n.multiply(-1);
                newPoints[i] = pt.add(n.multiply(strength * 50 * falloff));
            } else {
                newPoints[i] = pt;
            }
        } else {
            newPoints[i] = pt;
            falloffs[i] = 0;
        }
    }
    return { points: newPoints, falloffs: falloffs };
}

function processPath(path) {
    var segments = path.segments;
    var result = getNewPoints(path);
    var newPositions = result.points;
    var falloffs = result.falloffs;
    
    var wasSmooth = [];
    var tensions = []; 
    var originalHandles = [];
    
    for (var i = 0; i < segments.length; i++) {
        var seg = segments[i];
        var pt = seg.point;
        var prevSeg = seg.previous;
        var nextSeg = seg.next;
        if (!prevSeg && !path.closed && i === 0) prevSeg = null;
        if (!nextSeg && !path.closed && i === segments.length - 1) nextSeg = null;

        var hIn = seg.handleIn;
        var hOut = seg.handleOut;
        var isSmooth = false;
        
        originalHandles[i] = { in: hIn.clone(), out: hOut.clone() };

        if (!hIn.isZero() && !hOut.isZero()) {
             var angleDesc = Math.abs(hIn.angle - hOut.angle);
             if (Math.abs(angleDesc - 180) < 5 || Math.abs(angleDesc - 180 + 360) < 5) {
                 isSmooth = true;
             }
        } else if (!hIn.isZero() && hOut.isZero() && nextSeg) {
             // Single handle In (e.g. curve ending) + straight out
             var chordOut = nextSeg.point.subtract(pt);
             if (chordOut.length > 0.01) {
                 var diff = Math.abs(hIn.angle - chordOut.angle);
                 if (Math.abs(diff - 180) < 5 || Math.abs(diff - 180 + 360) < 5) isSmooth = true;
             }
        } else if (!hOut.isZero() && hIn.isZero() && prevSeg) {
             // Single handle Out (e.g. curve starting) + straight in
             var chordIn = pt.subtract(prevSeg.point);
             if (chordIn.length > 0.01) {
                 var diff = Math.abs(hOut.angle - chordIn.angle);
                 if (diff < 5 || diff > 355) isSmooth = true;
             }
        }
        wasSmooth[i] = isSmooth;
        
        var tIn = 0;
        var tOut = 0;
        
        if (prevSeg) {
            var chordLen = pt.subtract(prevSeg.point).length;
            if (chordLen > 0.001) tIn = hIn.length / chordLen;
        }
        if (nextSeg) {
            var chordLen = nextSeg.point.subtract(pt).length;
            if (chordLen > 0.001) tOut = hOut.length / chordLen;
        }
        tensions[i] = { in: tIn, out: tOut };
    }

    for (var i = 0; i < segments.length; i++) {
        var seg = segments[i];
        var pt = seg.point;
        var newPt = newPositions[i];
        var f = falloffs[i] * Math.min(1, Math.abs(strength));
        
        var prevSeg = seg.previous;
        var nextSeg = seg.next;
        if (!prevSeg && !path.closed && i === 0) prevSeg = null; 
        if (!nextSeg && !path.closed && i === segments.length - 1) nextSeg = null;

        var processed = false;

        if (wasSmooth[i] && prevSeg && nextSeg && f > 0.001) {
            var prevIdx = prevSeg.index;
            var nextIdx = nextSeg.index;
            var newPrevPt = newPositions[prevIdx];
            var newNextPt = newPositions[nextIdx];
            
            var chordIn = newPt.subtract(newPrevPt);
            var chordOut = newNextPt.subtract(newPt);
            
            if (chordIn.length > 0.001 && chordOut.length > 0.001) {
                var macroTangent = newNextPt.subtract(newPrevPt);
                if (macroTangent.length > 0.001) {
                    var tangent = macroTangent.normalize();
                    var lenIn = tensions[i].in * chordIn.length;
                    var lenOut = tensions[i].out * chordOut.length;
                    
                    var hInHarmonized = tangent.multiply(-lenIn);
                    var hOutHarmonized = tangent.multiply(lenOut);
                    
                    // Local fallback to blend with
                    var oldChordIn = pt.subtract(prevSeg.point);
                    var oldChordOut = nextSeg.point.subtract(pt);
                    var hInLocal = originalHandles[i].in.clone();
                    var hOutLocal = originalHandles[i].out.clone();
                    
                    if (oldChordIn.length > 0.001 && chordIn.length > 0.001) {
                        hInLocal = hInLocal.rotate(chordIn.angle - oldChordIn.angle).multiply(chordIn.length / oldChordIn.length);
                    }
                    if (oldChordOut.length > 0.001 && chordOut.length > 0.001) {
                        hOutLocal = hOutLocal.rotate(chordOut.angle - oldChordOut.angle).multiply(chordOut.length / oldChordOut.length);
                    }

                    // Blend based on effective intensity f
                    seg.handleIn = hInLocal.add(hInHarmonized.subtract(hInLocal).multiply(f));
                    seg.handleOut = hOutLocal.add(hOutHarmonized.subtract(hOutLocal).multiply(f));

                    processed = true;
                }
            }
        }
        
        if (!processed) {
            if (prevSeg) {
                 var prevIdx = prevSeg.index;
                 var newPrevPt = newPositions[prevIdx];
                 var prevPt = prevSeg.point;
                 
                 var oldChord = pt.subtract(prevPt);
                 var newChord = newPt.subtract(newPrevPt);
                 
                 if (oldChord.length > 0.001 && newChord.length > 0.001) {
                     var dAngle = newChord.angle - oldChord.angle;
                     var scale = newChord.length / oldChord.length;
                     seg.handleIn = seg.handleIn.rotate(dAngle).multiply(scale);
                 }
            }
            if (nextSeg) {
                 var nextIdx = nextSeg.index;
                 var newNextPt = newPositions[nextIdx];
                 var nextPt = nextSeg.point;
                 
                 var oldChord = nextPt.subtract(pt);
                 var newChord = newNextPt.subtract(newPt);
                 
                 if (oldChord.length > 0.001 && newChord.length > 0.001) {
                     var dAngle = newChord.angle - oldChord.angle;
                     var scale = newChord.length / oldChord.length;
                     seg.handleOut = seg.handleOut.rotate(dAngle).multiply(scale);
                 }
            }
        }
        seg.point = newPt;
    }
}

if (item instanceof paper.CompoundPath) {
    for (var j = 0; j < item.children.length; j++) {
        processPath(item.children[j]);
    }
} else if (item instanceof paper.Path) {
    processPath(item);
}

return item;`,
        ui: `
params.radius = params.radius ?? 250;
params.strength = params.strength ?? 0.5;
params.counterwise = params.counterwise ?? false;

folder.addBinding(params, 'radius', { min: 10, max: 1000 });
folder.addBinding(params, 'strength', { min: -5, max: 5 });
folder.addBinding(params, 'counterwise', { label: 'Counterwise' });
        `
    },
    "Character Push": {
        code: `// Item-based implementation: Translations only
if(typeof item === 'undefined' || !item) return point;

// var radius = lensData.params.radius;
// var strength = lensData.params.strength;

var vec = item.position.subtract(center);
var dist = vec.length;

if(dist <radius) {
    var t = 1 - (dist / radius);
    var falloff = t * t * (3 - 2 * t);
    var dampRange = radius * 0.1;
    var dampening = 1.0;

    if (dist < dampRange) {
        dampening = dist / dampRange;
        dampening = dampening * dampening; 
    }

    var pushVec = vec.normalize(strength * 20 * falloff * dampening);
    item.position = item.position.add(pushVec);
}

return item; `,
        ui: `
params.radius = params.radius ?? 300;
params.strength = params.strength ?? 2.0;

folder.addBinding(params, 'radius', { min: 10, max: 1000 });
folder.addBinding(params, 'strength', { min: -10, max: 10 });
        `
    },
    "Black Hole": {
        code: `var vec = point.subtract(center);
var dist = vec.length;
// var radius = lensData.params.radius;
// var strength = lensData.params.strength;

if (dist >= radius) return point;
var t = dist / radius;
var x = 1 - t;
var power = Math.max(0, lensData.params.power);
var falloff = Math.pow(x, power) * (x * (x * 6 - 15) + 10);
var distortion = strength * 10 * falloff;
return center.add(vec.normalize(dist * (1 + distortion))); `,
        ui: `
params.radius = params.radius ?? 440;
params.strength = params.strength ?? -1.05;
params.power = params.power ?? 10;

folder.addBinding(params, 'radius', { min: 10, max: 1000 });
folder.addBinding(params, 'strength', { min: -5, max: 5 });
folder.addBinding(params, 'power', { label: 'Falloff Power', min: 0, max: 20 });
        `
    },
    "Spherical Lens": {
        code: `var vec = point.subtract(center);
var dist = vec.length;
// var radius = lensData.params.radius;
// var strength = lensData.params.strength;

if (dist >= radius) return point;
var normalizedDist = (dist * strength) / radius;
var angle = normalizedDist * (Math.PI / 2);
if (angle > Math.PI / 2) angle = Math.PI / 2;
var projectedDist = radius * Math.sin(angle);
return center.add(vec.normalize(projectedDist)); `,
        ui: `
params.radius = params.radius ?? 400;
params.strength = params.strength ?? 1.0;

folder.addBinding(params, 'radius', { min: 10, max: 1000 });
folder.addBinding(params, 'strength', { min: 0, max: 5 });
        `
    },
    Twist: {
        code: `var vec = point.subtract(center);
var dist = vec.length;
// var radius = lensData.params.radius;
// var strength = lensData.params.strength;

if (dist >= radius) return point;
var factor = (radius - dist) / radius;
var angle = strength * Math.PI * 2 * Math.pow(factor, 2);
return center.add(vec.rotate(angle * (180 / Math.PI))); `,
        ui: `
params.radius = params.radius ?? 300;
params.strength = params.strength ?? 0.5;

folder.addBinding(params, 'radius', { min: 10, max: 1000 });
folder.addBinding(params, 'strength', { min: -2, max: 2 });
        `
    },
    Roll: {
        code: `var vec = point.subtract(center);
var dist = vec.length;
// var radius = lensData.params.radius;
// var strength = lensData.params.strength;

if (dist >= radius) return point;
var t = dist / radius;
var x = 1 - t;
var falloff = x * x * x * (x * (x * 6 - 15) + 10);
var ang = 25 * Math.PI / 180;
var n = new paper.Point(Math.cos(ang), Math.sin(ang));
var d = vec.dot(n);
var band = radius * 0.35;
var a = Math.max(0, 1 - Math.abs(d) / band);
a = a * a * falloff;
var reflected = point.subtract(n.multiply(2 * d * a * (0.9 + 0.6 * strength)));
var creasePush = n.multiply(-d * 0.15 * a * strength);
return reflected.add(creasePush); `,
        ui: `
params.radius = params.radius ?? 350;
params.strength = params.strength ?? 1.0;

folder.addBinding(params, 'radius', { min: 10, max: 1000 });
folder.addBinding(params, 'strength', { min: -2, max: 2 });
        `
    },
    Water: {
        code: `var vec = point.subtract(center);
var dist = vec.length;
// var radius = lensData.params.radius;
// var strength = lensData.params.strength;

if (dist >= radius) return point;
var t = dist / radius;
var x = 1 - t;
var falloff = x * x * x * (x * (x * 6 - 15) + 10);
var pleatCount = 7;
var pleatAngle = -15 * Math.PI / 180;
var sharpness = 0.75 + 0.6 * Math.abs(strength);
var n = new paper.Point(Math.cos(pleatAngle), Math.sin(pleatAngle));
var u = new paper.Point(-n.y, n.x);
var s = vec.dot(u) / radius; 
var w = pleatCount * Math.PI;
var wave = Math.sin(s * w);
var amp = (70 + 120 * Math.abs(strength)) * falloff;
var offset = n.multiply(wave * amp);
var crease = Math.sign(wave) * Math.pow(Math.abs(wave), sharpness);
offset = offset.multiply(0.35 + 0.65 * crease);
return point.add(offset);
`,
        ui: `
params.radius = params.radius ?? 400;
params.strength = params.strength ?? 0.5;

folder.addBinding(params, 'radius', { min: 10, max: 1000 });
folder.addBinding(params, 'strength', { min: 0, max: 2 });
        `
    },
    Spike: {
        code: `var v = point.subtract(center);
var r = v.length;
// var radius = lensData.params.radius;
// var strength = lensData.params.strength;

if (r >= radius || r < 0.0001) return point;
var t = r / radius;
var spikes = 24;
var sharpness = 3.5;
var amplitude = 0.45;
var theta = Math.atan2(v.y, v.x);
var wave = Math.cos(theta * spikes);
wave = Math.sign(wave) * Math.pow(Math.abs(wave), sharpness);
var r2 = r * (1 + amplitude * wave * strength * (1 - t));
return center.add(new paper.Point({
    length: r2,
    angle: theta * 180 / Math.PI
}));
`,
        ui: `
params.radius = params.radius ?? 300;
params.strength = params.strength ?? 0.5;

folder.addBinding(params, 'radius', { min: 10, max: 1000 });
folder.addBinding(params, 'strength', { min: 0, max: 2 });
        `
    },
    Spike2: {
        code: `var v = point.subtract(center);
var r = v.length;
// var radius = lensData.params.radius;
// var strength = lensData.params.strength;

if (r >= radius || r < 0.0001) return point;
var t = r / radius;
var falloff = Math.pow(1 - t, 2);
var spikes = 18;
var sharpness = 4.2;
var height = 0.6;
var theta = Math.atan2(v.y, v.x);
var outer = Math.pow(t, 2.5);
var wave = Math.cos(theta * spikes);
wave = Math.max(0, wave);
wave = Math.pow(wave, sharpness);
var r2 = r * (1 + height * wave * outer * strength);
return center.add(new paper.Point({
    length: r2,
    angle: theta * 180 / Math.PI
}));
`,
        ui: `
params.radius = params.radius ?? 300;
params.strength = params.strength ?? 0.5;

folder.addBinding(params, 'radius', { min: 10, max: 1000 });
folder.addBinding(params, 'strength', { min: 0, max: 2 });
        `
    },
    Spike3: {
        code: `var v = point.subtract(center);
var r = v.length;
// var radius = lensData.params.radius;
// var strength = lensData.params.strength;

if (r >= radius || r < 0.0001) return point;
var t = r / radius;
var teeth = 32;
var depth = 0.35;
var bias = 0.75;
var theta = Math.atan2(v.y, v.x);
var phase = (theta / (2 * Math.PI)) * teeth;
var frac = phase - Math.floor(phase);
var saw = frac < 0.5 ? frac * 2 : (1 - frac) * 2; // 0..1..0
var outer = Math.pow(t, bias);
var r2 = r * (1 + saw * depth * outer * strength);
return center.add(new paper.Point({
    length: r2,
    angle: theta * 180 / Math.PI
}));
`,
        ui: `
params.radius = params.radius ?? 300;
params.strength = params.strength ?? 0.5;

folder.addBinding(params, 'radius', { min: 10, max: 1000 });
folder.addBinding(params, 'strength', { min: 0, max: 2 });
        `
    },
    Holloween: {
        code: `var vec = point.subtract(center);
var dist = vec.length;
// var radius = lensData.params.radius;
// var strength = lensData.params.strength;

if (dist >= radius) return point;
var t = dist / radius;
var falloff = Math.pow(1 - t, 2.0);
var scale = 0.02;
var px = point.x * scale;
var py = point.y * scale;
var time = strength * 2.0;
var w1 = Math.sin(px * 2 + time) + Math.cos(py * 1.5 + time);
var w2 = Math.sin(px * 4 - py * 3 + time * 1.5);
var w3 = Math.cos(px * 6 + py * 6 - time);
var noise = w1 + w2 * 0.5 + w3 * 0.25;
var displaceX = Math.cos(noise * Math.PI) * 40 * strength * falloff;
var displaceY = Math.sin(noise * Math.PI) * 40 * strength * falloff;
return point.add(new paper.Point(displaceX, displaceY));
`,
        ui: `
params.radius = params.radius ?? 300;
params.strength = params.strength ?? 0.5;

folder.addBinding(params, 'radius', { min: 10, max: 1000 });
folder.addBinding(params, 'strength', { min: 0, max: 2 });
        `
    },
    DEMO: {
        code: `var vec = point.subtract(center);
var dist = vec.length;
// var radius = lensData.params.radius;
// var strength = lensData.params.strength;
var freqX = lensData.params.freqX;
var freqY = lensData.params.freqY;

if (dist >= radius) return point;
var t = dist / radius;
var falloff = Math.pow(1 - t, 1.0);
var valX = Math.sin(vec.x * freqX / 100 + strength * 5.0);
var valY = Math.sin(vec.y * freqY / 100 + strength * 5.0);
var displaceX = valX * 30 * strength * falloff;
var displaceY = valY * 30 * strength * falloff;
return point.add(new paper.Point(displaceX, displaceY));
`,
        ui: `
params.radius = params.radius ?? 2000;
params.strength = params.strength ?? 0.5;
params.freqX = params.freqX ?? 50;
params.freqY = params.freqY ?? 50;

folder.addBinding(params, 'radius', { min: 10, max: 3000 });
folder.addBinding(params, 'strength', { min: -5, max: 5 });
folder.addBinding(params, 'freqX', { min: 0, max: 200 });
folder.addBinding(params, 'freqY', { min: 0, max: 200 });
        `
    },
    Explosion: {
        code: `var vec = point.subtract(center);
var dist = vec.length;
// var radius = lensData.params.radius;
// var strength = lensData.params.strength;
var smooth = lensData.params.smooth;

if (dist >= radius) return point;
var t = dist / radius;
var x = 1 - t;
var falloff = x ^ 1 / x * (x * (x * 6 - 15) + smooth); // Smoother
var distortion = strength * falloff;
return center.add(vec.normalize(dist * (1 + distortion)));
`,
        ui: `
params.radius = params.radius ?? 500;
params.strength = params.strength ?? -1;
params.smooth = params.smooth ?? 5;

folder.addBinding(params, 'radius', { min: 10, max: 1000 });
folder.addBinding(params, 'strength', { min: -5, max: 5 });
folder.addBinding(params, 'smooth', { label: 'Smoothness', min: 0, max: 20 });
        `
    },
    "Cheese Hole": {
        code: `var vec = point.subtract(center);
var dist = vec.length;
// var radius = lensData.params.radius;
// var strength = lensData.params.strength;
var scaleVal = lensData.params.scale;

if (dist >= radius) return point;

// Perlin-ish noise approximation
var scale = 0.005;
var v = new paper.Point(vec.x * scale, vec.y * scale);
var n1 = Math.sin(v.x + scaleVal) * Math.cos(v.y + scaleVal);
var n2 = Math.cos(v.x * 0.7 - scaleVal) * Math.sin(v.y * 0.7 + scaleVal);
var noise = n1 + n2;

// If noise is high, push points away strongly to create voids
var push = noise * strength * 50;
var offset = new paper.Point(Math.cos(noise * 10), Math.sin(noise * 10)).multiply(push);

return point.add(offset); `,
        ui: `
params.radius = params.radius ?? 350;
params.strength = params.strength ?? 2.0;
params.scale = params.scale ?? 0;

folder.addBinding(params, 'radius', { min: 10, max: 1000 });
folder.addBinding(params, 'strength', { min: 0, max: 5 });
folder.addBinding(params, 'scale', { label: 'Phase Shift', min: 0, max: 10 });
        `
    },
    "Interpolation": {
        code: `// Font Interpolation (Min to Max)
if (typeof item === 'undefined' || !item) return item;

// var radius = lensData.params.radius;
// var strength = lensData.params.strength;
var dynamicLayout = lensData.params.dynamicLayout;

function processPath(path) {
    var minPath = path.data ? path.data.minVariation : null;
    var maxPath = path.data ? path.data.target : null;
    
    var useDynamicLayout = dynamicLayout;
    var layoutOffset = new paper.Point(0, 0);
    
    if (!useDynamicLayout && path.data && path.data.targetLayoutOffset) {
        layoutOffset = path.data.targetLayoutOffset;
    }

    if (!minPath) {
        minPath = path;
    }
    
    if (!maxPath) {
        return;
    }

    var minSegments = minPath.segments;
    var maxSegments = maxPath.segments;
    
    if (path instanceof paper.Path) {
        if (minSegments.length !== maxSegments.length) {
            return;
        }
        
        // STEP 1: Initialize entire path to MIN variation
        for (var i = 0; i < path.segments.length; i++) {
            var segCurrent = path.segments[i];
            var segMin = minSegments[i];
            
            segCurrent.point = segMin.point.clone();
            segCurrent.handleIn = segMin.handleIn.clone();
            segCurrent.handleOut = segMin.handleOut.clone();
        }
        
        // STEP 2: Interpolate to MAX only within filter radius
        for (var i = 0; i < path.segments.length; i++) {
            var segCurrent = path.segments[i];
            var segMin = minSegments[i];
            var segMax = maxSegments[i];
            
            var ptDist = segCurrent.point.getDistance(center);
            var t = 0;
            
            if (ptDist < radius) {
                var normDist = ptDist / radius;
                var x = 1 - normDist;
                var falloff = x * x * (3 - 2 * x);
                t = strength * falloff;
            }
                var p1 = segMin.point;
                var p2 = segMax.point.subtract(layoutOffset);
                
                var newPt = p1.add(p2.subtract(p1).multiply(t));
                
                var hIn1 = segMin.handleIn;
                var hIn2 = segMax.handleIn;
                var newHIn = hIn1.add(hIn2.subtract(hIn1).multiply(t));
                
                var hOut1 = segMin.handleOut;
                var hOut2 = segMax.handleOut;
                var newHOut = hOut1.add(hOut2.subtract(hOut1).multiply(t));
                
                segCurrent.point = newPt;
                segCurrent.handleIn = newHIn;
                segCurrent.handleOut = newHOut;
        }
    }
}

if (item.className === 'CompoundPath') {
    var minVariation = item.data ? item.data.minVariation : null;
    var target = item.data ? item.data.target : null;
    
    if (!minVariation) minVariation = item;
    
    if (target && target.className === 'CompoundPath' && 
        minVariation.className === 'CompoundPath' &&
        item.children.length === target.children.length) {
            
        for (var j = 0; j < item.children.length; j++) {
             processPath(item.children[j]);
        }
    }
} else if (item.className === 'Path') {
    processPath(item);
}

return item;`,
        ui: `
params.radius = params.radius ?? 2000;
params.strength = params.strength ?? 0.5;
params.dynamicLayout = params.dynamicLayout ?? false;
params.targetVariation = params.targetVariation ?? {};
params.targetFontName = params.targetFontName ?? 'None';

// Initialize variation values for axes if they don't exist
if (window.store.appState.variableFontAxes) {
    window.store.appState.variableFontAxes.forEach(axis => {
        if (params.targetVariation[axis.tag] === undefined) {
            params.targetVariation[axis.tag] = axis.max;
        }
    });
}

folder.addBinding(params, 'radius', { min: 10, max: 3000 });
folder.addBinding(params, 'strength', { min: -1, max: 1 });
folder.addBinding(params, 'dynamicLayout', { label: 'Dynamic Layout' });

folder.addBlade({ view: 'separator' });

if (!window.store.appState.variableFontAxes || window.store.appState.variableFontAxes.length === 0) {
    folder.addButton({ title: 'Load Target Font' }).on('click', () => {
        document.getElementById('font-input-2').click();
    });
    folder.addBinding(params, 'targetFontName', { label: 'Target Font', readonly: true });
} else {
    const fAxes = folder.addFolder({ title: 'Target Variation', expanded: true });
    window.store.appState.variableFontAxes.forEach(axis => {
        fAxes.addBinding(params.targetVariation, axis.tag, {
            label: axis.name,
            min: axis.min,
            max: axis.max,
            step: (axis.max - axis.min) / 100
        }).on('change', () => window.updateTextAsPath());
    });
}
        `
    },
    "Bevel (Library)": {
        code: `
if (typeof item === 'undefined' || !item) return item;

// var radius = lensData.params.radius;
// var strength = lensData.params.strength; // Corner Radius
var ignoreSmooth = lensData.params.ignoreSmooth;

if (typeof PaperRoundCorners !== 'undefined') {
    try {
        var radiusRaw = strength * 50; 
        if (radiusRaw < 0.1) return item;

        var segments = [];
        if (item.className === 'CompoundPath') {
            for (var i = 0; i < item.children.length; i++) {
                segments = segments.concat(item.children[i].segments);
            }
        } else if (item.className === 'Path') {
            segments = item.segments;
        }

        if (PaperRoundCorners.round) {
            var maxBevel = radiusRaw;
            var lensRadius = radius; 

            var limits = new Map();
            [...segments].forEach(function (seg) {
                var prev = seg.previous;
                var next = seg.next;
                if (!prev && !item.closed) prev = null;
                if (!next && !item.closed) next = null;

                var limit = maxBevel;

                if (prev && next) {
                    var lenIn = prev.curve.length;
                    var lenOut = seg.curve.length;
                    limit = Math.min(lenIn, lenOut) / 2;
                }
                limits.set(seg.index, limit);
            });

            [...segments].forEach(function (seg) {
                var dist = seg.point.getDistance(center);
                var t = 0;
                var inside = false;

                if (typeof lensData !== 'undefined' && lensData.shape === 'rect') {
                    var dx = Math.abs(seg.point.x - center.x);
                    var dy = Math.abs(seg.point.y - center.y);
                    var halfW = (lensData.params.width || radius * 2 || 0) / 2;
                    var halfH = (lensData.params.height || radius * 2 || 0) / 2;

                    if (dx < halfW && dy < halfH) {
                        var tx = dx / halfW;
                        var ty = dy / halfH;
                        var rawT = Math.max(tx, ty);
                        t = 1 - rawT;
                        inside = true;
                    }
                } else {
                    if (dist < lensRadius) {
                        t = 1 - (dist / lensRadius);
                        inside = true;
                    }
                }

                if (inside && t > 0) {
                    var falloff = t * t * (3 - 2 * t); 
                    var geometricLimit = limits.get(seg.index) || maxBevel;
                    var localR = Math.min(maxBevel * falloff, geometricLimit);

                    if (localR > 0.1) {
                        PaperRoundCorners.round(seg, localR, {
                            method: "cubic",
                            ignoreSmooth: ignoreSmooth
                        });
                    }
                }
            });
        }
    } catch (e) {
        console.error("Bevel Error", e);
    }
}

return item;`,
        ui: `
params.radius = params.radius ?? 200;
params.strength = params.strength ?? 0.5;
params.ignoreSmooth = params.ignoreSmooth ?? false;

folder.addBinding(params, 'radius', { min: 10, max: 1000 });
folder.addBinding(params, 'strength', { label: 'Corner Radius', min: 0, max: 2 });
folder.addBinding(params, 'ignoreSmooth', { label: 'Ignore Smooth' });
        `
    },
    // Offset (New)
    "Offset": {
        code: `
if (typeof item === 'undefined' || !item) return item;

// var radius = lensData.params.radius;
// var strength = lensData.params.strength;
var minWidth = lensData.params.minWidth;

function processPath(path) {
    if (!path.closed) return;

    var baseOffset = minWidth;
    var maxOffset = strength * 50;

    try {
        var centerDist = path.position.getDistance(center);
        var factor = 0;
        var t = 0;
        var inside = false;

        if (typeof lensData !== 'undefined' && lensData.shape === 'rect') {
            var dx = Math.abs(path.position.x - center.x);
            var dy = Math.abs(path.position.y - center.y);
            var halfW = (lensData.params.width || radius * 2 || 0) / 2;
            var halfH = (lensData.params.height || radius * 2 || 0) / 2;

            if (dx < halfW && dy < halfH) {
                var tx = dx / halfW;
                var ty = dy / halfH;
                var rawT = Math.max(tx, ty);
                t = 1 - rawT;
                inside = true;
            }
        } else {
            if (centerDist < radius) {
                t = 1 - (centerDist / radius);
                inside = true;
            }
        }

        if (inside && t > 0) {
            factor = t * t * (3 - 2 * t);
        }

        var currentOffset = baseOffset + (maxOffset - baseOffset) * factor;
        var finalPath = PaperOffset.offset(path, currentOffset, { join: 'round', insert: false });

        if (finalPath) {
            if (finalPath instanceof paper.Path && path instanceof paper.Path) {
                path.segments = finalPath.segments;
                finalPath.remove();
            }
        }

    } catch (e) {}
}

if (item instanceof paper.CompoundPath) {
    for (var j = 0; j < item.children.length; j++) {
        processPath(item.children[j]);
    }
} else if (item instanceof paper.Path) {
    processPath(item);
}

return item;`,
        ui: `
params.radius = params.radius ?? 300;
params.strength = params.strength ?? 0.5;
params.minWidth = params.minWidth ?? 0;

folder.addBinding(params, 'radius', { min: 10, max: 1000 });
folder.addBinding(params, 'strength', { min: -2, max: 2 });
folder.addBinding(params, 'minWidth', { label: 'Min Width', min: -50, max: 50 });
        `
    },
    "Wide Angle": {
        code: `var vec = point.subtract(center);
var dist = vec.length;
// var radius = lensData.params.radius;
// var strength = lensData.params.strength;

if (dist < 0.001 || dist >= radius) return point;

var t = dist / radius;
var power = 2 + (lensData.params.curvePower || 0) * 0.02;
var k = strength * 2.0;

var factor = Math.pow(t, power);
var scale = 1 + k * factor;

return center.add(vec.multiply(scale));
`,
        ui: `
params.radius = params.radius ?? 400;
params.strength = params.strength ?? 0.5;
params.curvePower = params.curvePower ?? 0;

folder.addBinding(params, 'radius', { min: 10, max: 1000 });
folder.addBinding(params, 'strength', { min: -2, max: 2 });
folder.addBinding(params, 'curvePower', { label: 'Curve Power', min: 0, max: 100 });
        `
    },
    "Smooth Curve": {
        code: `// Smooth Curve - C2 Continuity
if (typeof item === 'undefined' || !item) return item;

// var radius = lensData.params.radius;
// var strength = lensData.params.strength;

function processPath(path) {
    var segments = path.segments;
    if (segments.length < 2) return;

    var originalData = [];
    for (var i = 0; i < segments.length; i++) {
        var seg = segments[i];
        originalData[i] = {
            handleIn: seg.handleIn.clone(),
            handleOut: seg.handleOut.clone(),
            hasHandleIn: !seg.handleIn.isZero(),
            hasHandleOut: !seg.handleOut.isZero()
        };
    }

    for (var i = 0; i < segments.length; i++) {
        var seg = segments[i];
        var pt = seg.point;
        var original = originalData[i];

        if (!original.hasHandleIn && !original.hasHandleOut) continue;

        var dist = pt.getDistance(center);
        var t = 0;
        var inside = false;

        if (typeof lensData !== 'undefined' && lensData.shape === 'rect') {
            var dx = Math.abs(pt.x - center.x);
            var dy = Math.abs(pt.y - center.y);
            var halfW = (lensData.params.width || radius * 2 || 0) / 2;
            var halfH = (lensData.params.height || radius * 2 || 0) / 2;

            if (dx < halfW && dy < halfH) {
                var tx = dx / halfW;
                var ty = dy / halfH;
                var rawT = Math.max(tx, ty);
                t = 1 - rawT;
                inside = true;
            }
        } else {
            if (dist < radius) {
                t = 1 - (dist / radius);
                inside = true;
            }
        }

        if (!inside || t <= 0) continue;

        var falloff = t * t * (3 - 2 * t);
        var influence = strength * falloff;

        var prevSeg = seg.previous;
        var nextSeg = seg.next;

        if (!path.closed && (!prevSeg || !nextSeg)) continue;

        if (original.hasHandleIn && original.hasHandleOut && prevSeg && nextSeg) {
            var chordIn = pt.subtract(prevSeg.point);
            var chordOut = nextSeg.point.subtract(pt);

            if (chordIn.length > 0.001 && chordOut.length > 0.001) {
                var tangent = nextSeg.point.subtract(prevSeg.point).normalize();
                var smoothLenIn = chordIn.length / 3;
                var smoothLenOut = chordOut.length / 3;

                var smoothHandleIn = tangent.multiply(-smoothLenIn);
                var smoothHandleOut = tangent.multiply(smoothLenOut);

                seg.handleIn = original.handleIn.multiply(1 - influence)
                    .add(smoothHandleIn.multiply(influence));
                seg.handleOut = original.handleOut.multiply(1 - influence)
                    .add(smoothHandleOut.multiply(influence));
            }
        }
        else if (original.hasHandleIn && !original.hasHandleOut && nextSeg) {
            var chordOut = nextSeg.point.subtract(pt);
            if (chordOut.length > 0.001) {
                var dirIn = original.handleIn.normalize();
                var lenOut = chordOut.length / 3;
                var smoothHandleOut = dirIn.multiply(-lenOut);
                seg.handleOut = smoothHandleOut.multiply(influence);
            }
        }
        else if (original.hasHandleOut && !original.hasHandleIn && prevSeg) {
            var chordIn = pt.subtract(prevSeg.point);
            if (chordIn.length > 0.001) {
                var dirOut = original.handleOut.normalize();
                var lenIn = chordIn.length / 3;
                var smoothHandleIn = dirOut.multiply(-lenIn);
                seg.handleIn = smoothHandleIn.multiply(influence);
            }
        }
    }
}

if (item instanceof paper.CompoundPath) {
    for (var j = 0; j < item.children.length; j++) {
        processPath(item.children[j]);
    }
} else if (item instanceof paper.Path) {
    processPath(item);
}

return item; `,
        ui: `
params.radius = params.radius ?? 250;
params.strength = params.strength ?? 1.0;

folder.addBinding(params, 'radius', { min: 10, max: 1000 });
folder.addBinding(params, 'strength', { min: 0, max: 2 });
        `
    },
    "Auto Kerning": {
        code: `
// Auto Kerning (Post-Process)
// Logic ported from core/layout.js

if (!item) return;

// We expect 'item' to be a Group containing the characters.
var items = [];
if (item instanceof paper.Group || item instanceof paper.CompoundPath) {
    items = item.children;
} else if (Array.isArray(item)) {
    // If it's an array, we can't easily add debug items to it unless we wrap it or it's a reference to children
    items = item;
}

if (!items || items.length === 0) return item;

// Recursive helper
function applyKerning(list, strength, padding) {
    if (!list || list.length === 0) return;

    // Recurse first: Kern contents of any groups
    for (var i = 0; i < list.length; i++) {
        if (list[i].children) {
            applyKerning(list[i].children, strength, padding);
        }
    }

    if (list.length < 2) return;

    // Heuristic: If parent is CompoundPath, do NOT kern children
    if (list[0].parent instanceof paper.CompoundPath) {
        return;
    }

    // --- First Pass: Calculate Shifts per Line ---

    var useOriginalY = (list[0].data && list[0].data.originalLineY !== undefined);
    var currentLineY = useOriginalY ? list[0].data.originalLineY : list[0].bounds.center.y;
    var lineThreshold = useOriginalY ? 2.0 : list[0].bounds.height * 0.5;

    var totalShift = 0;
    var currentX = list[0].bounds.right;

    // Store items in the current line to apply centering later
    var currentLineItems = [list[0]];

    // Helper to flush (center) the current line
    var flushLine = function(lineItems, shiftAmount) {
        if (Math.abs(shiftAmount) > 0.01 && lineItems.length > 0) {
            var centerCorrection = new paper.Point(-shiftAmount / 2, 0);
            for(var k=0; k<lineItems.length; k++) {
                lineItems[k].translate(centerCorrection);
            }
        }
    };

    for (var i = 1; i < list.length; i++) {
        var it = list[i];
        var bounds = it.bounds;

        // Determine Y for line check
        var itemY;
        if (useOriginalY && it.data && it.data.originalLineY !== undefined) {
            itemY = it.data.originalLineY;
        } else {
            itemY = bounds.center.y;
        }

        // Check for Line Break
        if (Math.abs(itemY - currentLineY) > lineThreshold) {
            // End of Line detected.
            // Flush the PREVIOUS line with its final totalShift
            flushLine(currentLineItems, totalShift);

            // Start New Line
            totalShift = 0;
            currentLineY = itemY;
            currentLineItems = [it];
            if (!useOriginalY) lineThreshold = bounds.height * 0.5;
            currentX = bounds.right;
            continue;
        }

        // Add item to current line
        currentLineItems.push(it);

        var left = bounds.left;
        var idealLeft = currentX + padding;
        var shiftedLeft = left + totalShift;

        var localPush = 0;
        
        if (shiftedLeft < idealLeft) {
            localPush = idealLeft - shiftedLeft;
        }

        localPush *= strength;
        totalShift += localPush;

        if (Math.abs(totalShift) > 0.01) {
            it.translate(new paper.Point(totalShift, 0));
        }

        // Update currentX using the width of the bounds
        currentX = shiftedLeft + localPush + bounds.width; 
    }

    // Flush the last line
    flushLine(currentLineItems, totalShift);
}

// Params
// var strength = lensData.params.strength; 
var padding = lensData.params.padding || 0;
var showBounds = lensData.params.showBounds || false;

applyKerning(items, strength, padding);

// Debug: Show Bounds
if (showBounds && item instanceof paper.Group) {
    var debugGroup = new paper.Group();
    debugGroup.name = 'debug_bounds';
    debugGroup.data = { ignorePipelineStyle: true }; // Custom flag to ignore style
    
    // Flatten items for bounds display
    var allItems = [];
    function collect(node) {
        if (node.children && !(node instanceof paper.CompoundPath)) {
            for(var c=0; c<node.children.length; c++) collect(node.children[c]);
        } else {
            allItems.push(node);
        }
    }
    collect(item);
    
    for (var i = 0; i < allItems.length; i++) {
        var b = allItems[i].bounds;
        var rect = new paper.Path.Rectangle(b);
        rect.strokeColor = '#ff0000';
        rect.strokeWidth = 1;
        debugGroup.addChild(rect);
    }
    item.addChild(debugGroup);
}

return item; `,
        ui: `
params.radius = 0; 
params.strength = params.strength ?? 1.0;
params.padding = params.padding ?? 0;
params.showBounds = params.showBounds ?? false;

folder.addBinding(params, 'strength', { min: 0, max: 2 });
folder.addBinding(params, 'padding', { label: 'Padding', min: -50, max: 50 });
folder.addBinding(params, 'showBounds', { label: 'Show Bounds' });
        `
    },
    "Numbered Anchors": {
        code: `// 1. 初始化检查
if(typeof item === 'undefined' || !item) return point;

// 2. 配置参数 (从 lensData 获取或设置默认值)
var fontSize = (lensData.params && lensData.params.fontSize) || 10;
var labelOffset = (lensData.params && lensData.params.labelOffset) || 15;
var labelColor = (lensData.params && lensData.params.labelColor) || '#ff0000';

var labels = new paper.Group();
var placedBounds = [];

// --- 工具函数：防止标签重叠 ---
function getNonOverlappingPos(point, textItem, preferredOffset) {
    var angles = [0, 45, -45, 90, -90, 135, -135, 180, 225, -225, 270, -270, 315, -315];
    var bestPos = point.add(preferredOffset);

    for (var d = 1; d <= 3; d++) {
        for (var i = 0; i < angles.length; i++) {
            var offset = preferredOffset.rotate(angles[i]).multiply(d * 0.8 + 0.2);
            var testPos = point.add(offset);
            textItem.position = testPos;
            var bounds = textItem.bounds;

            var overlap = false;
            for (var j = 0; j < placedBounds.length; j++) {
                if (bounds.intersects(placedBounds[j])) {
                    overlap = true;
                    break;
                }
            }
            if (!overlap) {
                placedBounds.push(bounds);
                return testPos;
            }
        }
    }
    placedBounds.push(textItem.bounds);
    return bestPos;
}

// --- 工具函数：处理单条路径 ---
function processPath(path) {
    var segments = path.segments;
    for (var i = 0; i < segments.length; i++) {
        var seg = segments[i];
        var pt = seg.point;

        // 只有在透镜半径内的点才标注 (假设 center 和 radius 外部已定义)
        var vec = pt.subtract(center);
        if (vec.length < radius) {
            var n = null;
            if (seg.curve) n = seg.curve.getNormalAtTime(0);
            else if (seg.previous && seg.previous.curve) n = seg.previous.curve.getNormalAtTime(1);

            if (!n || n.isZero()) n = vec.normalize();
            else n = n.normalize();

            var label = new paper.PointText({
                content: i.toString(),
                fontSize: fontSize,
                fillColor: labelColor,
                justification: 'center',
                fontFamily: 'sans-serif',
                fontWeight: 'bold'
            });

            var preferredOffset = n.multiply(labelOffset);
            label.position = getNonOverlappingPos(pt, label, preferredOffset);
            labels.addChild(label);
        }
    }
}

// --- 工具函数：强制应用样式 ---
function recursiveApplyStyle(target) {
    if (target.children) {
        for (var i = 0; i < target.children.length; i++) {
            recursiveApplyStyle(target.children[i]);
        }
    }

    target.visible = true;
    target.opacity = 1.0;

    if (window.store && window.store.appState) {
        var state = window.store.appState;
        // 填充处理
        if (state.fillMode === "custom") target.fillColor = state.fillColor;
        else if (state.fillMode === "original") {
            target.fillColor = (target.data && target.data.originalStyle) ? target.data.originalStyle.fillColor : target.fillColor;
        } else target.fillColor = null;

        // 描边处理
        if (state.strokeMode === "custom") {
            target.strokeColor = state.strokeColor;
            target.strokeWidth = state.strokeWidth;
        } else if (state.strokeMode === "original") {
            target.strokeColor = (target.data && target.data.originalStyle) ? target.data.originalStyle.strokeColor : target.strokeColor;
            target.strokeWidth = (target.data && target.data.originalStyle) ? target.data.originalStyle.strokeWidth : (target.strokeWidth || 1);
        } else {
            // 如果没设置，给个默认色防止看不见
            target.strokeColor = '#333333';
            target.strokeWidth = 1;
        }
    } else {
        target.strokeColor = '#000000';
        target.strokeWidth = 1;
    }
}

// ================= 主逻辑开始 =================

// 3. 克隆原始 Item，确保原始数据不被破坏
var itemClone = item.clone();

// 4. 应用样式到克隆体
recursiveApplyStyle(itemClone);

// 5. 生成标签 (基于克隆体)
if (itemClone instanceof paper.CompoundPath) {
    for (var j = 0; j < itemClone.children.length; j++) {
        processPath(itemClone.children[j]);
    }
} else if (itemClone instanceof paper.Path) {
    processPath(itemClone);
}

// 6. 将原始 item 隐藏（因为它已经由 itemClone 代替显示了）
item.visible = false;

// 7. 打包返回
var result = new paper.Group([itemClone, labels]);
itemClone.bringToFront();
labels.bringToFront();

// 8. 标记该组跳过全局管线的样式覆盖，防止标签被涂色
result.data = result.data || {};
result.data.ignorePipelineStyle = true;

return result; `,
        ui: `
params.radius = params.radius ?? 400;
params.fontSize = params.fontSize ?? 12;
params.labelOffset = params.labelOffset ?? 20;
params.labelColor = params.labelColor ?? '#ff0000';

folder.addBinding(params, 'radius', { min: 10, max: 2000 });
folder.addBinding(params, 'fontSize', { label: 'Font Size', min: 6, max: 48, step: 1 });
folder.addBinding(params, 'labelOffset', { label: 'Label Offset', min: 5, max: 100 });
folder.addBinding(params, 'labelColor', { label: 'Label Color' });
`
    },
    "Rotate Handles": {
        code: `// Item-based
if (typeof item === 'undefined' || !item) return point;

// var radius = lensData.params.radius;
// var strength = lensData.params.strength;
var angleMax = lensData.params.angle;

function processPath(path) {
    var segments = path.segments;
    for (var i = 0; i < segments.length; i++) {
        var seg = segments[i];
        var pt = seg.point;

        var vec = pt.subtract(center);
        var dist = vec.length;

        if (dist < radius) {
            var r = 1 - (dist / radius);
            var falloff = r * r * (3 - 2 * r); // Smoothstep

            var rotation = angleMax * strength * falloff;

            seg.handleIn = seg.handleIn.rotate(rotation);
            seg.handleOut = seg.handleOut.rotate(rotation);
        }
    }
}

if (item instanceof paper.CompoundPath) {
    for (var j = 0; j < item.children.length; j++) {
        processPath(item.children[j]);
    }
} else if (item instanceof paper.Path) {
    processPath(item);
}

return item; `,
        ui: `
params.radius = params.radius ?? 300;
params.strength = params.strength ?? 1.0;
params.angle = params.angle ?? 180;

folder.addBinding(params, 'radius', { min: 10, max: 1000 });
folder.addBinding(params, 'strength', { min: -5, max: 5 });
folder.addBinding(params, 'angle', { label: 'Max Angle', min: 0, max: 360 });
`
    },
    "Scale Handles": {
        code: `// Item-based
if (typeof item === 'undefined' || !item) return point;

// var radius = lensData.params.radius;
// var strength = lensData.params.strength;
var maxScale = lensData.params.scale;

function processPath(path) {
    var segments = path.segments;
    for (var i = 0; i < segments.length; i++) {
        var seg = segments[i];
        var pt = seg.point;

        var vec = pt.subtract(center);
        var dist = vec.length;

        if (dist < radius) {
            var r = 1 - (dist / radius);
            var falloff = r * r * (3 - 2 * r); // Smoothstep

            // Scale factor based on distance (falloff) and strength
            var s = 1 + (maxScale - 1) * falloff * strength;

            seg.handleIn = seg.handleIn.multiply(s);
            seg.handleOut = seg.handleOut.multiply(s);
        }
    }
}

if (item instanceof paper.CompoundPath) {
    for (var j = 0; j < item.children.length; j++) {
        processPath(item.children[j]);
    }
} else if (item instanceof paper.Path) {
    processPath(item);
}

return item; `,
        ui: `
params.radius = params.radius ?? 300;
params.strength = params.strength ?? 1.0;
params.scale = params.scale ?? 2.0;

folder.addBinding(params, 'radius', { min: 10, max: 1000 });
folder.addBinding(params, 'strength', { min: -5, max: 5 });
folder.addBinding(params, 'scale', { label: 'Max Scale', min: 0, max: 5 });
`
    },
    "Boolean Round": {
        code: `// Boolean Intersection + Corner Rounding
if (typeof item === 'undefined' || !item) return point;

// 1. Create clipping shape based on lens properties
var clippingShape;
var r = lensData.effective?.radius || lensData.params?.radius || 400;

if (lensData.shape === 'rect') {
    var w = lensData.effective?.width || lensData.params?.width || (r * 2);
    var h = lensData.effective?.height || lensData.params?.height || (r * 2);
    clippingShape = new paper.Path.Rectangle({
        point: [center.x - w / 2, center.y - h / 2],
        size: [w, h]
    });
} else {
    clippingShape = new paper.Path.Circle(center, r);
}

// 2. Perform boolean intersection
// Note: item is a clone from the pipeline, so we can modify it or return new result
var result = item.intersect(clippingShape);
clippingShape.remove(); // Clean up helper

if (result && !result.isEmpty()) {
    // 3. Rounding / Smoothing
    var strength = lensData.params.strength || 0;
    
    function applyRounding(path) {
        if (path instanceof paper.CompoundPath) {
            path.children.forEach(applyRounding);
        } else if (path instanceof paper.Path) {
            if (strength > 0) {
                // Use a factor that feels good in the UI
                path.smooth({ 
                    type: 'catmull-rom', 
                    factor: strength * 0.1
                });
            }
        }
    }
    
    applyRounding(result);
    
    result.data = result.data || {};
    result.data.ignorePipelineStyle = false; 
    
    return result;
}

// If no intersection, return an empty hidden path so it disappears outside the lens
var empty = new paper.Path();
empty.visible = false;
return empty; // Discard outside path`,
        ui: `
params.radius = params.radius ?? 300;
params.strength = params.strength ?? 5.0;

folder.addBinding(params, 'radius', { label: 'Operation Range', min: 10, max: 1000 });
folder.addBinding(params, 'strength', { label: 'Roundness', min: 0, max: 10 });
        `
    },
    "Complex Transform": {
        code: `// Custom Complex Plane Transformation using Math.js
var vec = point.subtract(center);
var scale = radius || 500; 

// Make sure math.js is loaded
if (typeof math === 'undefined') return point;

// Default constants
var c = math.complex(lensData.params.cre || 0, lensData.params.cim || 0);
var z_in = math.complex(vec.x / scale, vec.y / scale);

// Space Inversion
if (lensData.params.invertSpace) {
    if (z_in.re !== 0 || z_in.im !== 0) {
        z_in = math.divide(1, z_in);
    }
}

// Compile custom formula once
if (!lensData.__mathCode || lensData.__formula !== lensData.params.formula) {
    try {
        var funcText = lensData.params.formula || "z";
        lensData.__mathCode = math.compile(funcText);
        lensData.__formula = lensData.params.formula;
        lensData.__fnError = null;
    } catch(e) {
        lensData.__fnError = e.message;
        lensData.__mathCode = null;
        lensData.__formula = lensData.params.formula;
    }
}

var result_z;
if (lensData.__fnError || !lensData.__mathCode) {
    result_z = z_in; 
} else {
    try {
        // Evaluate the compiled expression with current scope
        var scope = { z: z_in, c: c, i: math.complex(0, 1) };
        result_z = lensData.__mathCode.evaluate(scope);
        // Ensure result is a complex number
        if (typeof result_z === 'number') {
            result_z = math.complex(result_z, 0);
        } else if (!result_z || result_z.re === undefined) {
             result_z = z_in;
        }
    } catch(e) {
        result_z = z_in;
    }
}

var final_x = result_z.re * scale;
var final_y = result_z.im * scale;

// Blend with strength parameter
var mix_x, mix_y;
if (lensData.params.inverseDirection) {
    mix_x = vec.x - (final_x - vec.x) * strength;
    mix_y = vec.y - (final_y - vec.y) * strength;
} else {
    mix_x = vec.x + (final_x - vec.x) * strength;
    mix_y = vec.y + (final_y - vec.y) * strength;
}

return center.add(new paper.Point(mix_x, mix_y));
        `,
        ui: `
params.formula = params.formula ?? "z^2 + c";
params.radius = params.radius ?? 500;
params.strength = params.strength ?? 1.0;
params.cre = params.cre ?? 0.0;
params.cim = params.cim ?? 0.0;
params.invertSpace = params.invertSpace ?? false;
params.inverseDirection = params.inverseDirection ?? false;

folder.addBinding(params, 'formula', { view: "text", label: "f(z) =" });
folder.addBinding(params, 'radius', { label: 'Scale Base', min: 10, max: 2000 });
folder.addBinding(params, 'strength', { label: 'Mix Strength', min: 0, max: 1 });
folder.addBinding(params, 'invertSpace', { label: 'Invert z (1/z)' });
folder.addBinding(params, 'inverseDirection', { label: 'Reverse Push' });
const cFolder = folder.addFolder({ title: "Constant c", expanded: true });
cFolder.addBinding(params, 'cre', { label: 'Re(c)', min: -2, max: 2 });
cFolder.addBinding(params, 'cim', { label: 'Im(c)', min: -2, max: 2 });
folder.addBinding({ msg: 'Use math.js syntax (e.g. sin(z)*c)' }, 'msg', { label: 'Info', readonly: true });
        `
    },
    "Complex Transform 2": {
        code: `// Custom Complex Plane Transformation using Math.js
var vec = point.subtract(center);
var dist = vec.length;

// Outside the effect radius, return original point
if (dist >= radius) return point;

// The scale base defines the math coordinate system separately from the ring radius
var scale = lensData.params.scaleBase || 500; 

// Make sure math.js is loaded
if (typeof math === 'undefined') return point;

// Default constants
var c = math.complex(lensData.params.cre || 0, lensData.params.cim || 0);
var z_in = math.complex(vec.x / scale, vec.y / scale);

// Space Inversion
if (lensData.params.invertSpace) {
    if (z_in.re !== 0 || z_in.im !== 0) {
        z_in = math.divide(1, z_in);
    }
}

// Compile custom formula once
if (!lensData.__mathCode || lensData.__formula !== lensData.params.formula) {
    try {
        var funcText = lensData.params.formula || "z";
        lensData.__mathCode = math.compile(funcText);
        lensData.__formula = lensData.params.formula;
        lensData.__fnError = null;
    } catch(e) {
        lensData.__fnError = e.message;
        lensData.__mathCode = null;
        lensData.__formula = lensData.params.formula;
    }
}

var result_z;
if (lensData.__fnError || !lensData.__mathCode) {
    result_z = z_in; 
} else {
    try {
        // Evaluate the compiled expression with current scope
        var scope = { z: z_in, c: c, i: math.complex(0, 1) };
        result_z = lensData.__mathCode.evaluate(scope);
        // Ensure result is a complex number
        if (typeof result_z === 'number') {
            result_z = math.complex(result_z, 0);
        } else if (!result_z || result_z.re === undefined) {
             result_z = z_in;
        }
    } catch(e) {
        result_z = z_in;
    }
}

var final_x = result_z.re * scale;
var final_y = result_z.im * scale;

// Falloff (fade out towards the radius edge)
var falloff = 1.0;
var falloffPower = lensData.params.falloff;
if (falloffPower > 0) {
    var t = dist / radius;
    falloff = Math.pow(Math.max(0, 1 - t), falloffPower);
}

// Blend with strength and falloff parameter
var mix_x, mix_y;
if (lensData.params.inverseDirection) {
    mix_x = vec.x - (final_x - vec.x) * strength * falloff;
    mix_y = vec.y - (final_y - vec.y) * strength * falloff;
} else {
    mix_x = vec.x + (final_x - vec.x) * strength * falloff;
    mix_y = vec.y + (final_y - vec.y) * strength * falloff;
}

return center.add(new paper.Point(mix_x, mix_y));
        `,
        ui: `
params.formula = params.formula ?? "z^2 + c";
params.radius = params.radius ?? 500;
params.scaleBase = params.scaleBase ?? 500;
params.strength = params.strength ?? 1.0;
params.falloff = params.falloff ?? 1.0;
params.cre = params.cre ?? 0.0;
params.cim = params.cim ?? 0.0;
params.invertSpace = params.invertSpace ?? false;
params.inverseDirection = params.inverseDirection ?? false;

folder.addBinding(params, 'formula', { view: "text", label: "f(z) =" });
folder.addBinding(params, 'radius', { label: 'Radius (Ring)', min: 10, max: 2000 });
folder.addBinding(params, 'falloff', { label: 'Falloff Edge', min: 0, max: 5 });
folder.addBinding(params, 'strength', { label: 'Mix Strength', min: 0, max: 2 });
folder.addBinding(params, 'scaleBase', { label: 'Math Base (1.0)', min: 10, max: 2000 });
folder.addBinding(params, 'invertSpace', { label: 'Invert z (1/z)' });
folder.addBinding(params, 'inverseDirection', { label: 'Reverse Push' });
const cFolder = folder.addFolder({ title: "Constant c", expanded: true });
cFolder.addBinding(params, 'cre', { label: 'Re(c)', min: -2, max: 2 });
cFolder.addBinding(params, 'cim', { label: 'Im(c)', min: -2, max: 2 });
folder.addBinding({ msg: 'Use math.js syntax (e.g. sin(z)*c)' }, 'msg', { label: 'Info', readonly: true });
        `
    }
};
