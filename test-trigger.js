import http from 'http';
http.get('http://localhost:3000/api/pushinfo', (res) => {
    let data = '';
    res.on('data', c => data += c);
    res.on('end', () => console.log(res.statusCode, data));
});
