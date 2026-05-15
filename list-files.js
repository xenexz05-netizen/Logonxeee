import fs from 'fs';
import path from 'path';

function walk(dir) {
    let results = [];
    if (dir.includes('node_modules') || dir.includes('.git') || dir.includes('dist')) return results;
    const list = fs.readdirSync(dir);
    list.forEach(function(file) {
        file = path.join(dir, file);
        const stat = fs.statSync(file);
        if (stat && stat.isDirectory()) { 
            results = results.concat(walk(file));
        } else { 
            results.push(file);
        }
    });
    return results;
}

console.log(walk('.').join('\n'));
