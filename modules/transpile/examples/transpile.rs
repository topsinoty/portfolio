fn main() -> std::io::Result<()> {
    let mut paths = std::env::args().skip(1);
    let (Some(input), Some(output)) = (paths.next(), paths.next()) else {
        return Err(std::io::ErrorKind::InvalidInput.into());
    };
    let module =
        topsi_transpile::module::module(&std::fs::read(input)?).map_err(std::io::Error::other)?;
    std::fs::write(output, module)
}
