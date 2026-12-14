cd /workspace/work/enoch/bake/src/gebco
for n in "n90.0_s0.0" "n0.0_s-90.0"; do for w in "w-180.0_e-90.0" "w-90.0_e0.0" "w0.0_e90.0" "w90.0_e180.0"; do
 f=gebco_2024_${n}_${w}.tif
 [ -f $f.ok ] && continue
 curl -s -C - --retry 5 -o $f https://dap.ceda.ac.uk/bodc/gebco/global/gebco_2024/ice_surface_elevation/geotiff/$f && touch $f.ok
 echo "$f $(date)"
done; done
echo DONE
